/* global api, bell, layout, ui */
// FR3 + FR12 US12-2: notifications.html, with All / Unread tabs grouped by Today and Earlier.
// The rows, the day groups and "Mark all as read" are shared with the bell popover (bell.js).
(() => {
  const allPanel = document.getElementById('all-panel');
  const unreadPanel = document.getElementById('unread-panel');
  const markAllButton = document.getElementById('mark-all-read');

  function markReadButton(notification) {
    const button = ui.el('button', {
      className: 'btn mr-2 shrink-0',
      text: 'Mark as read',
      attrs: { type: 'button', 'data-variant': 'ghost', 'data-size': 'sm' },
    });
    button.addEventListener('click', () => markRead(notification.id));
    return button;
  }

  function groupSection({ label, items }) {
    const rows = items.map((item) => bell.row(item, item.isRead ? null : markReadButton(item)));
    return ui.el(
      'section',
      { className: 'mt-6 first:mt-0' },
      ui.el('h2', { className: 'font-medium', text: label }),
      ui.el('ul', { className: 'mt-3 divide-y rounded-lg border bg-card' }, ...rows),
    );
  }

  function render(panel, notifications, showEmpty) {
    if (notifications.length === 0) {
      showEmpty(panel);
      return;
    }
    panel.removeAttribute('aria-busy');
    panel.replaceChildren(...bell.groupByDay(notifications).map(groupSection));
  }

  const showCaughtUp = (panel) =>
    ui.empty(panel, {
      icon: 'check-check',
      title: 'You’re all caught up',
      body: 'New notifications show up here until you read them.',
    });

  async function load() {
    try {
      const notifications = await api.get('/notifications');
      const unread = notifications.filter(({ isRead }) => !isRead);
      render(allPanel, notifications, bell.showEmpty);
      render(unreadPanel, unread, showCaughtUp);
      markAllButton.disabled = unread.length === 0;
    } catch (error) {
      [allPanel, unreadPanel].forEach((panel) => ui.errorState(panel, error, load));
    }
  }

  async function markRead(id) {
    try {
      await api.patch(`/notifications/${id}/read`);
      await Promise.all([load(), layout.refreshUnreadCount()]);
    } catch (error) {
      ui.toast({ category: 'error', title: 'Could not mark as read', description: error.message });
    }
  }

  markAllButton.addEventListener('click', () => bell.markAllRead(load));
  document.addEventListener(bell.READ_EVENT, load); // "Mark all as read" in the bell popover
  [allPanel, unreadPanel].forEach((panel) => ui.skeletonRows(panel));
  layout.userReady.then(load).catch((error) => ui.errorState(allPanel, error));
})();
