// FR11 US11-2: the pure helpers of public/js/my-tasks.js (the page state that lives in the
// URL, and the "Showing 21–22 of 22" summary), run in a sandbox without a browser.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MY_TASKS_FILE = path.join(__dirname, '../../../public/js/my-tasks.js');

function loadMyTasks() {
  const sandbox = { URLSearchParams };
  vm.createContext(sandbox);
  return vm.runInContext(`${fs.readFileSync(MY_TASKS_FILE, 'utf8')}\nmyTasks;`, sandbox);
}

const DEFAULTS = { q: '', priority: '', status: '', sort: 'asc', page: 1 };

describe('public/js/my-tasks.js', () => {
  const myTasks = loadMyTasks();

  // US11-2 AC3: reading the page state from the address bar. Equivalence partitioning:
  // missing → default · valid → kept · invalid (a value the API would reject) → default.
  it.each([
    ['an empty query string', '', DEFAULTS],
    [
      'every value given and valid',
      '?q=home&priority=HIGH&status=TO_DO&sort=desc&page=3',
      { q: 'home', priority: 'HIGH', status: 'TO_DO', sort: 'desc', page: 3 },
    ],
    ['an unknown priority', '?priority=URGENT', DEFAULTS],
    ['an unknown status', '?status=IN_REVIEW', DEFAULTS],
    ['an unknown sort', '?sort=sideways', DEFAULTS],
    ['page 0 (below the first page)', '?page=0', DEFAULTS],
    ['page -2', '?page=-2', DEFAULTS],
    ['page 1.5', '?page=1.5', DEFAULTS],
    ['page abc', '?page=abc', DEFAULTS],
    ['page 1 (lowest valid)', '?page=1', DEFAULTS],
    ['page 2', '?page=2', { ...DEFAULTS, page: 2 }],
    ['a q with spaces and %', '?q=100%25%20done', { ...DEFAULTS, q: '100% done' }],
  ])('US11-2 AC3 readState: %s', (_case, search, expected) => {
    expect({ ...myTasks.readState(search) }).toEqual(expected);
  });

  it.each([
    ['the defaults → nothing in the URL', DEFAULTS, ''],
    ['only a search', { ...DEFAULTS, q: 'home' }, 'q=home'],
    [
      'everything',
      { q: 'home page', priority: 'HIGH', status: 'DONE', sort: 'desc', page: 2 },
      'q=home+page&priority=HIGH&status=DONE&sort=desc&page=2',
    ],
  ])('US11-2 AC3 toQuery: %s', (_case, state, expected) => {
    expect(myTasks.toQuery(state)).toBe(expected);
  });

  it('US11-2 AC3 a state survives the trip through the URL unchanged (reload, shared link)', () => {
    const state = {
      q: 'Report 100%',
      priority: 'LOW',
      status: 'IN_PROGRESS',
      sort: 'desc',
      page: 4,
    };

    expect({ ...myTasks.readState(`?${myTasks.toQuery(state)}`) }).toEqual(state);
  });

  // US11-2 AC2: boundary values on the total for 20 rows per page (0, 1, 20, 21, 40, 41)
  it.each([
    [
      'no tasks',
      { page: 1, total: 0 },
      { text: 'No tasks', pageCount: 0, hasPrevious: false, hasNext: false },
    ],
    [
      '1 task',
      { page: 1, total: 1 },
      { text: 'Showing 1–1 of 1', pageCount: 1, hasPrevious: false, hasNext: false },
    ],
    [
      'exactly one full page',
      { page: 1, total: 20 },
      { text: 'Showing 1–20 of 20', pageCount: 1, hasPrevious: false, hasNext: false },
    ],
    [
      'one more than a page',
      { page: 1, total: 21 },
      { text: 'Showing 1–20 of 21', pageCount: 2, hasPrevious: false, hasNext: true },
    ],
    [
      'page 2 of 21',
      { page: 2, total: 21 },
      { text: 'Showing 21–21 of 21', pageCount: 2, hasPrevious: true, hasNext: false },
    ],
    [
      'page 2 of 41',
      { page: 2, total: 41 },
      { text: 'Showing 21–40 of 41', pageCount: 3, hasPrevious: true, hasNext: true },
    ],
  ])('US11-2 AC2 pageSummary: %s', (_case, paging, expected) => {
    expect({ ...myTasks.pageSummary({ ...paging, pageSize: 20 }) }).toEqual(expected);
  });

  it.each([
    ['the defaults', DEFAULTS, false],
    ['a search', { ...DEFAULTS, q: 'x' }, true],
    ['a priority', { ...DEFAULTS, priority: 'LOW' }, true],
    ['a status', { ...DEFAULTS, status: 'DONE' }, true],
    ['only another sort or page (not a filter)', { ...DEFAULTS, sort: 'desc', page: 2 }, false],
  ])('US5-3 hasFilters: %s', (_case, state, expected) => {
    expect(myTasks.hasFilters(state)).toBe(expected);
  });
});
