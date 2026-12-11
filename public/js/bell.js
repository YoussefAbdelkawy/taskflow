/* global api, layout, ui */
/* exported bell */
// FR12 US12-2: the bell popover on every page, and the notification rows it shares with
// notifications.html. The shell (layout.js) dispatches "taskflow:open-notifications"; this
// script takes the event over with preventDefault(), so the shell does not open the page.
const bell = (() => {
  const READ_EVENT = 'taskflow:notifications-read';
  const LATEST = 5;
  const MS_PER_MINUTE = 60000;
  const MINUTES_PER_HOUR = 60;
  const HOURS_PER_DAY = 24;
  const DAYS_PER_WEEK = 7;

  /**
   * @param {string} createdAt - ISO time
   * @param {Date} [now]
   * @returns {string} "Just now", "5m ago", "3h ago", "2d ago", then the date ("29 Nov")
   */
  function formatAge(createdAt, now = new Date()) {
    const created = new Date(createdAt);
    const minutes = Math.floor((now - created) / MS_PER_MINUTE);
    const hours = Math.floor(minutes / MINUTES_PER_HOUR);
    const days = Math.floor(hours / HOURS_PER_DAY);
    // Imperative: the smallest unit that fits wins
    if (minutes < 1) return 'Just now';
    if (hours < 1) return `${minutes}m ago`;
    if (days < 1) return `${hours}h ago`;
    if (days < DAYS_PER_WEEK) return `${days}d ago`;
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(created);
  }

  /**
   * @param {{ createdAt: string }[]} notifications - newest first
   * @param {Date} [now]
   * @returns {{ label: string, items: object[] }[]} Today and Earlier, without empty groups
   */
  function groupByDay(notifications, now = new Date()) {
    const isToday = ({ createdAt }) => new Date(createdAt).toDateString() === now.toDateString();
    // Declarative: describe both groups, then keep the ones that have something in them
    return [
      { label: 'Today', items: notifications.filter(isToday) },
      { label: 'Earlier', items: notifications.filter((item) => !isToday(item)) },
    ].filter(({ items }) => items.length > 0);
  }

  const helpers = { formatAge, groupByDay };
  // The unit tests load this file without a browser; they only need the helpers above
  if (typeof document === 'undefined') return helpers;

  // A type that is not listed here gets the bell icon
  const ICONS = Object.freeze({
    ASSIGNED: 'user-plus',
    DUE_SOON: 'clock',
    OVERDUE: 'triangle-alert',
    COMMENTED: 'message-square',
  });

  let panel = null;
  let list = null;
  let markAllButton = null;

  const bellButton = () => document.getElementById('open-notifications');
  const isOpen = () => panel !== null && !panel.hidden;

  // US12-2 AC3: opening a notification marks it as read. The page waits for the answer, because
  // leaving would cancel the request; if it fails, the task still opens.
  async function openTask(event, notification) {
    if (notification.isRead) return;
    const opensNewTab = event.ctrlKey || event.metaKey || event.shiftKey;
    if (!opensNewTab) event.preventDefault();
    const { href } = event.currentTarget;
    try {
      await api.patch(`/notifications/${notification.id}/read`);
    } catch {
      // the notification stays unread and can be opened again
    }
    if (opensNewTab) layout.refreshUnreadCount();
    else location.href = href;
  }

  /**
   * @param {object} notification
   * @param {HTMLElement} [action] - shown at the end of the row
   * @returns {HTMLElement} one <li>: unread dot, icon, message (opens the task), age
   */
  function row(notification, action) {
    const { type, message, taskId, isRead, createdAt } = notification;
    const link = ui.el(
      'a',
      {
        className: 'flex min-w-0 flex-1 items-start gap-3 px-4 py-2.5',
        attrs: { href: `task.html?id=${taskId}` },
      },
      ui.el(
        'span',
        { className: 'mt-1.5 size-2 shrink-0' },
        isRead
          ? null
          : ui.el('span', {
              className: 'status-dot block bg-primary',
              attrs: { role: 'img', 'aria-label': 'Unread' },
            }),
      ),
      ui.icon(ICONS[type] ?? 'bell', 'mt-0.5 text-muted-foreground'),
      ui.el(
        'span',
        { className: 'min-w-0 flex-1' },
        ui.el('span', {
          className: `block break-words ${isRead ? 'text-muted-foreground' : ''}`,
          text: message,
        }),
        ui.el('time', {
          className: 'text-xs text-muted-foreground',
          text: formatAge(createdAt),
          attrs: { datetime: createdAt, title: new Date(createdAt).toLocaleString() },
        }),
      ),
    );
    link.addEventListener('click', (event) => openTask(event, notification));
    return ui.el('li', { className: 'flex items-center hover:bg-muted/50' }, link, action);
  }

  const showEmpty = (container) =>
    ui.empty(container, {
      icon: 'bell',
      title: 'No notifications yet',
      body: 'Assignments, due dates and comments on your tasks show up here.',
    });

  /**
   * effects: marks everything as read, refreshes the count, then runs onDone; a failure is
   *          shown in a toast
   */
  async function markAllRead(onDone) {
    try {
      await api.patch('/notifications/read-all');
      await Promise.all([onDone(), layout.refreshUnreadCount()]);
    } catch (error) {
      ui.toast({ category: 'error', title: 'Could not mark as read', description: error.message });
    }
  }

  async function load() {
    markAllButton.disabled = true;
    if (!list.hasChildNodes()) ui.skeletonRows(list, LATEST);
    try {
      const [latest, { count }] = await Promise.all([
        api.get(`/notifications?limit=${LATEST}`),
        api.get('/notifications/unread-count'),
      ]);
      markAllButton.disabled = count === 0;
      if (latest.length === 0) {
        showEmpty(list);
        return;
      }
      list.removeAttribute('aria-busy');
      list.replaceChildren(
        ui.el('ul', { className: 'divide-y' }, ...latest.map((item) => row(item))),
      );
    } catch (error) {
      ui.errorState(list, error, load);
    }
  }

  function build() {
    markAllButton = ui.el('button', {
      className: 'btn',
      text: 'Mark all as read',
      attrs: { type: 'button', 'data-variant': 'ghost', 'data-size': 'sm' },
    });
    markAllButton.addEventListener('click', () => {
      panel.focus(); // the button is about to be disabled, which would drop the focus
      // Tell the page too, so an open notifications.html stops showing them as unread
      markAllRead(async () => {
        await load();
        document.dispatchEvent(new CustomEvent(READ_EVENT));
      });
    });
    list = ui.el('div', { className: 'max-h-96 overflow-y-auto' });
    panel = ui.el(
      'div',
      {
        className:
          'fixed right-4 top-12 z-50 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-sm outline-none md:right-6',
        attrs: {
          id: 'notifications-popover',
          role: 'dialog',
          'aria-label': 'Notifications',
          tabindex: '-1',
        },
      },
      ui.el(
        'div',
        { className: 'flex items-center justify-between border-b py-1.5 pl-4 pr-1.5' },
        ui.el('h2', { className: 'font-medium', text: 'Notifications' }),
        markAllButton,
      ),
      list,
      ui.el(
        'div',
        { className: 'border-t p-1.5' },
        ui.el('a', {
          className: 'btn w-full',
          text: 'View all notifications',
          attrs: { href: 'notifications.html', 'data-variant': 'ghost', 'data-size': 'sm' },
        }),
      ),
    );
    panel.hidden = true;
    // Next to the bell, so Tab goes from the bell into the popover
    bellButton().after(panel);
  }

  function close({ returnFocus = false } = {}) {
    if (!isOpen()) return;
    panel.hidden = true;
    bellButton().setAttribute('aria-expanded', 'false');
    if (returnFocus) bellButton().focus();
  }

  function open() {
    if (!panel) build();
    panel.hidden = false;
    bellButton().setAttribute('aria-expanded', 'true');
    panel.focus();
    load();
  }

  document.addEventListener('taskflow:open-notifications', (event) => {
    event.preventDefault();
    if (isOpen()) close();
    else open();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close({ returnFocus: true });
  });
  document.addEventListener('pointerdown', (event) => {
    const isInside = panel?.contains(event.target) || bellButton()?.contains(event.target);
    if (!isInside) close();
  });

  return { ...helpers, row, showEmpty, markAllRead, READ_EVENT };
})();
