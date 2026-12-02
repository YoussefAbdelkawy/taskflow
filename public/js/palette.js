/* global api, ui */
/* exported palette */
// FR11 US11-1: the command palette (Ctrl/Cmd K or the topbar Search button, on every page).
// The shell (layout.js) dispatches "taskflow:open-search"; this script takes the event over
// with preventDefault(), so the shell does not fall back to opening my-tasks.html.
// It asks GET /api/search (one endpoint, the SearchService facade) and shows two groups,
// Tasks and Projects. The markup is Basecoat's command dialog in "manual filter" mode: the
// server filters, Basecoat gives ↑/↓/Enter, and the native <dialog> closes on Esc.
const palette = (() => {
  /** US11-1: wait this long after the last key before asking the server. */
  const DEBOUNCE_MS = 150;
  const MAX_LENGTH = 100; // the API's search text limit
  const DIALOG_ID = 'command-palette';
  const MENU_ID = `${DIALOG_ID}-menu`;
  const HINT = 'Type to search your tasks and projects';
  const NOTHING_TO_SEARCH = Object.freeze({ query: '', tasks: [], projects: [] });

  /**
   * @param {string} text - a task title or project name
   * @param {string} query - what was searched for
   * @returns {{ text: string, isMatch: boolean }[]} text cut into pieces; every piece that
   *          matches query (ignoring case) is marked, so the page can wrap it in <mark>
   * modifies: nothing
   */
  function highlightParts(text, query) {
    if (!query) return [{ text, isMatch: false }];
    // Imperative: walk along the title and cut at every match. indexOf takes the query
    // literally, so "(" or "%" need no escaping (a RegExp would)
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const parts = [];
    let from = 0;
    let at = lowerText.indexOf(lowerQuery);
    while (at !== -1) {
      if (at > from) parts.push({ text: text.slice(from, at), isMatch: false });
      parts.push({ text: text.slice(at, at + query.length), isMatch: true });
      from = at + query.length;
      at = lowerText.indexOf(lowerQuery, from);
    }
    if (from < text.length) parts.push({ text: text.slice(from), isMatch: false });
    return parts;
  }

  /**
   * @param {{ tasks: object[], projects: object[] }} results - GET /api/search
   * @returns {{ label: string, items: object[] }[]} the Tasks and Projects groups, each item
   *          with an element id, a label and the page it opens; empty groups are left out
   * modifies: nothing
   */
  function groupsFor({ tasks, projects }) {
    // Declarative: describe each group, then keep the ones that have something in them
    return [
      {
        label: 'Tasks',
        items: tasks.map((task) => ({
          id: `palette-task-${task.id}`,
          label: task.title,
          href: `task.html?id=${task.id}`,
          meta: task.projectName,
          status: task.status,
        })),
      },
      {
        label: 'Projects',
        items: projects.map((project) => ({
          id: `palette-project-${project.id}`,
          label: project.name,
          href: `project.html?id=${project.id}`,
        })),
      },
    ].filter((group) => group.items.length > 0);
  }

  const helpers = { DEBOUNCE_MS, highlightParts, groupsFor };
  // The unit tests load this file without a browser; they only need the helpers above
  if (typeof document === 'undefined') return helpers;

  let dialog = null;
  let command = null;
  let input = null;
  let menu = null;
  let timer = null;
  let latestRequest = 0; // an older, slower answer must never replace a newer one

  function highlighted(text, query) {
    return highlightParts(text, query).map((part) =>
      part.isMatch
        ? ui.el('mark', {
            className: 'bg-transparent font-semibold text-foreground',
            text: part.text,
          })
        : part.text,
    );
  }

  function itemElement(item, query) {
    return ui.el(
      'a',
      { attrs: { role: 'menuitem', id: item.id, href: item.href } },
      item.status ? ui.statusDot(item.status) : ui.icon('folder'),
      ui.el('span', { className: 'truncate' }, ...highlighted(item.label, query)),
      item.meta
        ? ui.el('span', {
            className: 'ml-auto truncate text-xs text-muted-foreground',
            text: item.meta,
          })
        : null,
    );
  }

  function groupElement(group, query) {
    const headingId = `${DIALOG_ID}-${group.label.toLowerCase()}`;
    return ui.el(
      'div',
      { attrs: { role: 'group', 'aria-labelledby': headingId } },
      ui.el('div', { text: group.label, attrs: { role: 'heading', id: headingId } }),
      ...group.items.map((item) => itemElement(item, query)),
    );
  }

  // Shown by Basecoat's CSS when the menu has no items
  function setEmptyText(text) {
    menu.dataset.empty = text;
  }

  function render(results) {
    menu.replaceChildren(...groupsFor(results).map((group) => groupElement(group, results.query)));
    setEmptyText(results.query ? `No tasks or projects match “${results.query}”` : HINT);
    menu.removeAttribute('aria-busy');
    command.refresh?.(); // Basecoat re-reads the items and selects the first one
  }

  async function search(text) {
    latestRequest += 1;
    const request = latestRequest;
    menu.setAttribute('aria-busy', 'true');
    try {
      const results = await api.get(`/search?q=${encodeURIComponent(text)}`);
      if (request === latestRequest) render(results);
    } catch (error) {
      if (request !== latestRequest) return;
      menu.replaceChildren();
      setEmptyText(error.message); // the server's own text, e.g. "Cannot reach the server"
      menu.removeAttribute('aria-busy');
      command.refresh?.();
    }
  }

  function onInput() {
    clearTimeout(timer);
    const text = input.value.trim();
    if (!text) {
      latestRequest += 1; // forget any answer still on its way
      render(NOTHING_TO_SEARCH);
      return;
    }
    timer = setTimeout(() => search(text), DEBOUNCE_MS);
  }

  function build() {
    input = ui.el('input', {
      attrs: {
        type: 'text',
        id: `${DIALOG_ID}-input`,
        placeholder: 'Search tasks and projects…',
        'aria-label': 'Search tasks and projects',
        autocomplete: 'off',
        autocorrect: 'off',
        spellcheck: 'false',
        role: 'combobox',
        'aria-autocomplete': 'list',
        'aria-expanded': 'true',
        'aria-controls': MENU_ID,
        maxlength: String(MAX_LENGTH),
      },
    });
    menu = ui.el('div', {
      attrs: { role: 'menu', id: MENU_ID, 'aria-orientation': 'vertical', 'data-empty': HINT },
    });
    command = ui.el(
      'div',
      { className: 'command', attrs: { 'data-filter': 'manual' } },
      ui.el('header', {}, ui.icon('search'), input),
      menu,
    );
    dialog = ui.el(
      'dialog',
      { className: 'command-dialog', attrs: { id: DIALOG_ID, 'aria-label': 'Search' } },
      command,
    );
    // A click on the backdrop (outside the panel) closes it, as in Basecoat's own markup
    dialog.addEventListener('pointerdown', (event) => {
      dialog.dataset.backdropPress = String(event.target === dialog);
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog && dialog.dataset.backdropPress === 'true') dialog.close();
    });
    input.addEventListener('input', onInput);
    document.body.append(dialog);
    window.basecoat?.init('command'); // keyboard handling for the new .command
  }

  /** Opens the palette with the cursor in the search box (keeps the last search). */
  function open() {
    if (!dialog) build();
    if (dialog.open) return;
    dialog.showModal();
    input.focus();
    input.select();
  }

  // The shell's hook: taking it over stops the fallback link to my-tasks.html
  document.addEventListener('taskflow:open-search', (event) => {
    event.preventDefault();
    open();
  });

  return { ...helpers, open };
})();
