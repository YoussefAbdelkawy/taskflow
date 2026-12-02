/**
 * HTTP in, JSON out for the command palette (FR11). It only knows SearchService.search:
 * which repositories answer, and how, stays behind the facade.
 */
class SearchController {
  constructor({ searchService }) {
    this.searchService = searchService;
  }

  // US11-1: GET /api/search?q=home. q is passed on as sent (missing, text, or an array when
  // repeated); the service decides what is valid.
  search = (req, res) => {
    res.json(this.searchService.search(req.user, req.query.q));
  };
}

module.exports = SearchController;
