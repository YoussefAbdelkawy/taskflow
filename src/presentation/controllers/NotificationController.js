class NotificationController {
  constructor({ notificationService }) {
    this.notificationService = notificationService;
  }

  listMine = (req, res) => {
    // FR12 US12-2: ?limit=abc becomes NaN, which the service rejects with 400
    const limit = req.query.limit === undefined ? undefined : Number(req.query.limit);
    res.json(this.notificationService.listMine(req.user, { limit }));
  };

  unreadCount = (req, res) => {
    res.json({ count: this.notificationService.unreadCount(req.user) });
  };

  markRead = (req, res) => {
    res.json(this.notificationService.markRead({ id: Number(req.params.id), user: req.user }));
  };

  markAllRead = (req, res) => {
    res.json({ updated: this.notificationService.markAllRead(req.user) });
  };
}

module.exports = NotificationController;
