/* global api, ui */
/* exported activityFeed */
// FR9: shared project and task activity timelines.
const activityFeed = (() => {
  const PAGE_SIZE = 20;

  function entry(item) {
    const time = new Date(item.occurredAt);
    const taskLink = item.taskId
      ? ui.el('a', {
          className: 'text-xs text-muted-foreground hover:underline',
          text: 'Open task',
          attrs: { href: `task.html?id=${item.taskId}` },
        })
      : null;
    return ui.el(
      'li',
      { className: 'flex items-start gap-3 px-4 py-3' },
      ui.avatar(item.actorName),
      ui.el(
        'div',
        { className: 'min-w-0 flex-1' },
        ui.el(
          'p',
          {},
          ui.el('span', { className: 'font-medium', text: item.actorName }),
          ui.el('span', { text: ` ${item.summary}` }),
        ),
        taskLink,
      ),
      ui.el('time', {
        className: 'shrink-0 text-xs text-muted-foreground',
        text: time.toLocaleString(),
        attrs: { datetime: item.occurredAt },
      }),
    );
  }

  function render(container, data, { loadPage, emptyBody }) {
    if (data.items.length === 0) {
      ui.empty(container, {
        icon: 'activity',
        title: 'No activity yet',
        body: emptyBody,
      });
      return;
    }

    const list = ui.el(
      'ol',
      { className: 'divide-y rounded-lg border bg-card' },
      ...data.items.map(entry),
    );
    const previous = ui.el('button', {
      className: 'btn',
      text: 'Previous',
      attrs: { type: 'button', 'data-variant': 'outline', 'data-size': 'sm' },
    });
    const next = ui.el('button', {
      className: 'btn',
      text: 'Next',
      attrs: { type: 'button', 'data-variant': 'outline', 'data-size': 'sm' },
    });
    previous.disabled = !data.hasPrevious;
    next.disabled = !data.hasNext;
    previous.addEventListener('click', () => loadPage(data.page - 1));
    next.addEventListener('click', () => loadPage(data.page + 1));
    container.removeAttribute('aria-busy');
    container.replaceChildren(
      list,
      ui.el(
        'nav',
        {
          className: 'mt-3 flex items-center justify-between',
          attrs: { 'aria-label': 'Activity pages' },
        },
        ui.el('span', {
          className: 'text-xs text-muted-foreground',
          text: `Page ${data.page} · ${PAGE_SIZE} entries per page`,
        }),
        ui.el('div', { className: 'flex gap-2' }, previous, next),
      ),
    );
  }

  async function load({ container, endpoint, page = 1, title }) {
    const heading = ui.el('h2', { className: 'font-medium', text: title });
    const content = ui.el('div', { className: 'mt-3' });
    ui.skeletonRows(content);
    container.replaceChildren(heading, content);
    try {
      const data = await api.get(`${endpoint}?page=${page}`);
      render(content, data, {
        loadPage: (nextPage) => load({ container, endpoint, page: nextPage, title }),
        emptyBody:
          title === 'Task activity'
            ? 'Changes to this task will appear here.'
            : 'Changes to this project will appear here.',
      });
    } catch (error) {
      ui.errorState(content, error, () => load({ container, endpoint, page, title }));
    }
  }

  function loadProject({ projectId, container }) {
    return load({
      container,
      endpoint: `/projects/${projectId}/activity`,
      title: 'Project activity',
    });
  }

  function loadTask({ taskId, container }) {
    return load({
      container,
      endpoint: `/tasks/${taskId}/activity`,
      title: 'Task activity',
    });
  }

  return { loadProject, loadTask };
})();
