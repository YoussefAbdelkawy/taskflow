// FR11: the one rule for search text, shared by the command palette (GET /api/search) and the
// My tasks search box (GET /api/tasks?q=), so both accept and reject exactly the same text.
const { ValidationError } = require('../errors/AppError');

/** US11-1 / US11-2: the longest search text accepted, counted after trimming. */
const MAX_SEARCH_LENGTH = 100;

/**
 * @param {unknown} text - the raw ?q= value: missing, a string, or something else
 * @returns {string} the trimmed text; '' means "nothing to search for"
 * requires: nothing
 * effects: returns '' for a missing value; throws ValidationError if text is not a string or
 *          is longer than MAX_SEARCH_LENGTH after trimming. % and _ stay as typed: the
 *          repository matches them literally
 * modifies: nothing
 */
function normalizeSearchText(text) {
  // Imperative: one guard clause per rule, stop at the first problem
  if (text === undefined) return '';
  if (typeof text !== 'string') throw new ValidationError('Search text must be text');
  const trimmed = text.trim();
  if (trimmed.length > MAX_SEARCH_LENGTH) {
    throw new ValidationError(`Search text must be at most ${MAX_SEARCH_LENGTH} characters`);
  }
  return trimmed;
}

module.exports = { normalizeSearchText, MAX_SEARCH_LENGTH };
