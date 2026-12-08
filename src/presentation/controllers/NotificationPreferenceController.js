/** FR12 US12-1: the logged-in user's own notification switches. */
class NotificationPreferenceController {
  constructor({ preferenceService }) {
    this.preferenceService = preferenceService;
  }

  list = (req, res) => {
    res.json(this.preferenceService.list(req.user));
  };

  update = (req, res) => {
    res.json(this.preferenceService.update({ changes: req.body, user: req.user }));
  };
}

module.exports = NotificationPreferenceController;
