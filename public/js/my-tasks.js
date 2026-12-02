/* global api, ui, layout */
/* exported myTasks */
// FR5 + FR11 US11-2 "My tasks": the logged-in user's tasks as a table, searched, filtered,
// sorted and paged on the server (GET /api/tasks, total in X-Total-Count). The state lives in
// the URL (history.replaceState), so a reload or a shared link shows the same view (AC3).
const myTasks = (() => {
  const PAGE_SIZE = 20; // US11-2 AC2 (also the API's default)
  const SEARCH_DEBOUNCE_MS = 250;
  const SKELETON_ROWS = 5;
  const COLUMN_COUNT = 6;
  const PRIORITIES = Object.freeze(['HIGH', 'MEDIUM', 'LOW']);
  const STATUSES = Object.freeze(['TO_DO', 'IN_PROGRESS', 'DONE']);
  const SORTS = Object.freeze(['asc', 'desc']);
  /** The view with nothing chosen; only values that differ from it go into the URL. */
  const DEFAULT_STATE = Object.freeze({ q: '', priority: '', status: '', sort: 'asc', page: 1 });
  const EMPTY_MESSAGE = 'No tasks found'; // US5-3

  const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

  /**
   * @param {string} search - location.search, e.g. "?q=home&page=2"
   * @returns {{ q: string, priority: string, status: string, sort: string, page: number }}
   *          the page state; a missing or invalid value falls back to the default, so an old
   *          or edited link never shows an error
   * modifies: nothing
   */
  function readState(search) {
    const params = new URLSearchParams(search);
    const page = Number(params.get('page'));
    return {
      q: params.get('q') ?? DEFAULT_STATE.q,
      priority: oneOf(params.get('priority'), PRIORITIES, DEFAULT_STATE.priority),
      status: oneOf(params.get('status'), STATUSES, DEFAULT_STATE.status),
      sort: oneOf(params.get('sort'), SORTS, DEFAULT_STATE.sort),
      page: Number.isInteger(page) && page >= 1 ? page : DEFAULT_STATE.page,
    };
  }

  /**
   * @param {object} state - as readState returns it
   * @returns {string} the query string (no "?") with only the values that are not defaults,
   *          in a fixed order; used both for the address bar and for GET /api/tasks
   * modifies: nothing
   */
  function toQuery(state) {
    // Declarative: the keys whose value differs from the default, as URL parameters
    const changed = Object.keys(DEFAULT_STATE)
      .filter((key) => state[key] !== DEFAULT_STATE[key])
      .map((key) => [key, String(state[key])]);
    return new URLSearchParams(changed).toString();
  }

  /**
   * @param {{ page: number, pageSize: number, total: number }} paging
   * @returns {{ text: string, pageCount: number, hasPrevious: boolean, hasNext: boolean }}
   * modifies: nothing
   */
  function pageSummary({ page, pageSize, total }) {
    const pageCount = Math.ceil(total / pageSize);
    if (total === 0) return { text: 'No tasks', pageCount, hasPrevious: false, hasNext: false };
    const first = (page - 1) * pageSize + 1;
    const last = Math.min(page * pageSize, total);
    return {
      text: `Showing ${first}–${last} of ${total}`,
      pageCount,
      hasPrevious: page > 1,
      hasNext: page < pageCount,
    };
  }

  /** @returns {boolean} true if a search or a filter narrows the list (sort and page do not) */
  const hasFilters = (state) => Boolean(state.q || state.priority || state.status);

  const helpers = { readState, toQuery, pageSummary, hasFilters };
  // The unit tests load this file without a browser; they only need the helpers above
  if (typeof document === 'undefined') return helpers;

  const form = document.getElementById('filter-form');
  const searchBox = document.getElementById('task-search');
  const list = document.getElementById('my-task-list');
  const table = document.getElementById('my-tasks-table');
  const statePanel = document.getElementById('my-tasks-state');
  const pagination = document.getElementById('pagination');
  const summaryText = document.getElementById('page-summary');
  const previousButton = document.getElementById('prev-page');
  const nextButton = document.getElementById('next-page');
  const clearButton = document.getElementById('clear-filters');

  let state = readState(location.search);
  let projectNames = new Map();
  let latestRequest = 0; // an older, slower answer must never replace a newer one
  let searchTimer = null;

  function fillForm() {
    searchBox.value = state.q;
    form.elements.priority.value = state.priority;
    form.elements.status.value = state.status;
    form.elements.sort.value = state.sort;
  }

  // A new search or filter always starts again at page 1
  const stateFromForm = () => ({
    q: searchBox.value.trim(),
    priority: form.elements.priority.value,
    status: form.elements.status.value,
    sort: form.elements.sort.value,
    page: DEFAULT_STATE.page,
  });

  // AC3: replaceState, so typing in the search box does not fill the Back button's history
  function saveToUrl() {
    const query = toQuery(state);
    history.replaceState(null, '', query ? `?${query}` : location.pathname);
    clearButton.hidden = !hasFilters(state);
  }

  function showPanel(which) {
    table.hidden = which !== 'table';
    if (which === 'table') statePanel.replaceChildren();
    if (which !== 'table') pagination.hidden = true;
  }

  function showLoading() {
    showPanel('table');
    list.setAttribute('aria-busy', 'true');
    list.replaceChildren(
      ...Array.from({ length: SKELETON_ROWS }, () =>
        ui.el(
          'tr',
          {},
          ui.el(
            'td',
            { attrs: { colspan: String(COLUMN_COUNT) } },
            ui.el('div', { className: 'skeleton h-4 w-full' }),
          ),
        ),
      ),
    );
  }

  function taskRow(task) {
    const due = ui.formatDue(task.dueDate, ui.todayIso(), { isDone: task.status === 'DONE' });
    const link = ui.el('a', {
      className: 'font-medium hover:underline',
      text: task.title, // text, never innerHTML
      attrs: { href: `task.html?id=${task.id}` },
    });
    const row = ui.el(
      'tr',
      { className: 'cursor-pointer' },
      ui.el('td', {
        className: 'hidden font-mono text-xs text-muted-foreground sm:table-cell',
        text: `TF-${task.id}`,
      }),
      ui.el('td', { className: 'whitespace-normal' }, link), // long titles wrap on a phone
      ui.el('td', {
        className: 'hidden text-muted-foreground md:table-cell',
        text: projectNames.get(task.projectId) ?? '—',
      }),
      ui.el('td', {}, ui.priorityBadge(task.priority)),
      ui.el(
        'td',
        {},
        ui.el(
          'span',
          { className: 'inline-flex items-center gap-2' },
          ui.statusDot(task.status), // its aria-label names the status on every screen size
          // On a phone only the dot is shown, so the Due column still fits
          ui.el('span', {
            className: 'hidden sm:inline',
            text: ui.STATUS[task.status]?.label ?? task.status,
            attrs: { 'aria-hidden': 'true' },
          }),
        ),
      ),
      ui.el('td', {
        className: `text-right text-xs ${due.isLate ? 'text-status-blocked' : 'text-muted-foreground'}`,
        text: due.text,
      }),
    );
    // DESIGN.md: the whole row opens the task; the title stays a real link for the keyboard
    row.addEventListener('click', (event) => {
      if (!event.target.closest('a')) link.click();
    });
    return row;
  }

  function showRows(tasks, summary) {
    showPanel('table');
    list.removeAttribute('aria-busy');
    // Declarative: one row per task, in the order the server sorted them
    list.replaceChildren(...tasks.map(taskRow));
    pagination.hidden = false;
    summaryText.textContent = summary.text;
    previousButton.disabled = !summary.hasPrevious;
    nextButton.disabled = !summary.hasNext;
  }

  function clearFiltersButton() {
    const button = ui.el('button', {
      className: 'btn',
      text: 'Clear filters',
      attrs: { type: 'button', 'data-variant': 'outline', 'data-size': 'sm' },
    });
    button.addEventListener('click', clearFilters);
    return button;
  }

  // US5-3: an empty result is a normal answer, explained, never an error
  function showEmpty() {
    showPanel('state');
    if (hasFilters(state)) {
      ui.empty(statePanel, {
        icon: 'search-x',
        title: EMPTY_MESSAGE,
        body: 'Nothing matches this search and these filters. Try other words or clear the filters.',
        action: clearFiltersButton(),
      });
      return;
    }
    ui.empty(statePanel, {
      icon: 'circle-check',
      title: 'No tasks assigned to you',
      body: 'When a project manager assigns you a task, it shows up here.',
    });
  }

  function showError(error) {
    showPanel('state');
    ui.errorState(statePanel, error, showTasks); // the server's message and "Try again"
  }

  async function showTasks() {
    latestRequest += 1;
    const request = latestRequest;
    showLoading();
    try {
      const { items, total } = await api.getPage(`/tasks?${toQuery(state)}`);
      if (request !== latestRequest) return;
      const summary = pageSummary({ page: state.page, pageSize: PAGE_SIZE, total });
      if (items.length === 0 && total > 0) {
        // A page past the end (an old link, or tasks finished since): show the last page
        goToPage(summary.pageCount);
        return;
      }
      if (total === 0) {
        showEmpty();
        return;
      }
      showRows(items, summary);
    } catch (error) {
      if (request === latestRequest) showError(error);
    }
  }

  function goToPage(page) {
    state = { ...state, page };
    saveToUrl();
    showTasks();
  }

  function applyForm() {
    clearTimeout(searchTimer);
    state = stateFromForm();
    saveToUrl();
    showTasks();
  }

  function clearFilters() {
    state = { ...DEFAULT_STATE, sort: state.sort };
    fillForm();
    saveToUrl();
    showTasks();
  }

  // The column shows the project's name; the task only carries its id
  async function loadProjectNames() {
    try {
      const projects = await api.get('/projects');
      return new Map(projects.map((project) => [project.id, project.name]));
    } catch {
      return new Map(); // the table still works, with "—" in the Project column
    }
  }

  // The selects apply at once; the search box waits until typing pauses
  form.addEventListener('change', (event) => {
    if (event.target !== searchBox) applyForm();
  });
  searchBox.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(applyForm, SEARCH_DEBOUNCE_MS);
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    applyForm();
  });
  clearButton.addEventListener('click', clearFilters);
  previousButton.addEventListener('click', () => goToPage(state.page - 1));
  nextButton.addEventListener('click', () => goToPage(state.page + 1));

  fillForm();
  saveToUrl(); // drops invalid values from an edited link
  showLoading();
  layout.userReady
    .then(async () => {
      projectNames = await loadProjectNames();
      await showTasks();
    })
    .catch(showError);

  return helpers;
})();
