// FR11 US11-2 AC2: cutting a sorted list into pages. Pure: same input → same output, the
// input list is never changed.
const { ValidationError } = require('../errors/AppError');

/** US11-2 AC2: My tasks shows 20 rows per page. */
const DEFAULT_PAGE_SIZE = 20;
const FIRST_PAGE = 1;
/** The largest page a client may ask for, so one request cannot ask for everything. */
const MAX_PAGE_SIZE = 100;

const isWholeNumberFrom = (value, lowest) => Number.isInteger(value) && value >= lowest;

/**
 * @param {object[]} items - already filtered and sorted
 * @param {{ page?: number, pageSize?: number }} paging - 1-based page; both optional
 * @returns {{ items: object[], total: number, page: number, pageSize: number }} the items of
 *          that page (empty past the last page) and how many items there are in all
 * requires: nothing
 * effects: uses page 1 and DEFAULT_PAGE_SIZE when they are missing; throws ValidationError if
 *          page is not a whole number ≥ 1 or pageSize is not a whole number from 1 to 100
 * modifies: nothing
 */
function paginate(items, { page = FIRST_PAGE, pageSize = DEFAULT_PAGE_SIZE }) {
  // Imperative: check each value with a guard clause before using it
  if (!isWholeNumberFrom(page, FIRST_PAGE)) {
    throw new ValidationError('Page must be a whole number of at least 1');
  }
  if (!isWholeNumberFrom(pageSize, 1) || pageSize > MAX_PAGE_SIZE) {
    throw new ValidationError(`Page size must be a whole number from 1 to ${MAX_PAGE_SIZE}`);
  }

  const start = (page - FIRST_PAGE) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
}

module.exports = { paginate, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE };
