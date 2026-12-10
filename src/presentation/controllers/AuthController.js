const { tokenFrom } = require('../middleware/authenticate');

const CREATED = 201;
const NO_CONTENT = 204;

/** HTTP in, JSON out for signing up, logging in and logging out. */
class AuthController {
  constructor({ authService }) {
    this.authService = authService;
  }

  login = (req, res) => {
    res.json(this.authService.login(req.body));
  };

  register = (req, res) => {
    res.status(CREATED).json(this.authService.register(req.body)); // US13-2
  };

  logout = (req, res) => {
    this.authService.logout(tokenFrom(req));
    res.status(NO_CONTENT).end();
  };

  me = (req, res) => {
    res.json(req.user);
  };
}

module.exports = AuthController;
