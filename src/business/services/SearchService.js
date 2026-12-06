const { normalizeSearchText } = require('../rules/searchText');

/** US11-1 AC2: the palette shows at most this many tasks and this many projects. */
const MAX_RESULTS_PER_GROUP = 8;

/**
 * FR11 Facade: the command palette needs "my tasks and projects whose title matches", which
 * takes two repositories, a membership check, a length rule, a limit and LIKE escaping.
 * This class hides all of that behind one method, so SearchController (and the page) only
 * ever see search(user, text) and one JSON shape.
 */
class SearchService {
  /**
   * @param {object} deps
   * @param {object} deps.taskRepository - needs searchByTitle({ userId, text, limit })
   * @param {object} deps.projectRepository - needs searchByName({ userId, text, limit })
   */
  constructor({ taskRepository, projectRepository }) {
    this.taskRepository = taskRepository;
    this.projectRepository = projectRepository;
  }

  /**
   * @param {{ id: number }} user - the logged-in user (req.user)
   * @param {unknown} text - the raw ?q= value
   * @returns {{ query: string, tasks: object[], projects: object[] }} the trimmed query and, for
   *          each group, at most MAX_RESULTS_PER_GROUP items from projects user belongs to
   * requires: user is logged in
   * effects: returns empty groups without asking the repositories when the trimmed text is
   *          empty; throws ValidationError if text is not a string or is over 100 characters
   *          after trimming
   * modifies: nothing
   */
  search(user, text) {
    const query = normalizeSearchText(text);
    if (!query) return { query, tasks: [], projects: [] };

    // The user id always comes from the login, so nobody can search someone else's projects
    const criteria = { userId: user.id, text: query, limit: MAX_RESULTS_PER_GROUP };
    return {
      query,
      tasks: this.taskRepository.searchByTitle(criteria),
      projects: this.projectRepository.searchByName(criteria),
    };
  }
}

module.exports = SearchService;
