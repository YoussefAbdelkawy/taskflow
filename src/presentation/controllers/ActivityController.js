/** HTTP in, JSON out for FR9. Access rules and pagination live in ActivityService. */
class ActivityController {
  constructor({ activityService }) {
    this.activityService = activityService;
  }

  listProject = (req, res) => {
    res.json(
      this.activityService.listProjectActivity({
        projectId: Number(req.params.id),
        page: req.query.page,
        user: req.user,
      }),
    );
  };

  listTask = (req, res) => {
    res.json(
      this.activityService.listTaskActivity({
        taskId: Number(req.params.id),
        page: req.query.page,
        user: req.user,
      }),
    );
  };
}

module.exports = ActivityController;
