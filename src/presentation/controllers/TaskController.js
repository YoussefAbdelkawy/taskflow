/** HTTP in, JSON out for FR1. Ids from the URL and body become numbers; the rules live in TaskService. */
const CREATED = 201;
const NO_CONTENT = 204;
// FR11 US11-2: how many tasks match, whatever page was asked for
const TOTAL_COUNT_HEADER = 'X-Total-Count';

class TaskController {
  constructor({ taskService }) {
    this.taskService = taskService;
  }

  create = (req, res) => {
    const { title, description, assigneeId, dueDate, priority } = req.body ?? {};
    const task = this.taskService.createTask(
      {
        projectId: Number(req.params.projectId),
        title,
        description,
        assigneeId: Number(assigneeId),
        dueDate,
        priority,
      },
      req.user,
    );
    res.status(CREATED).json(task);
  };

  listByProject = (req, res) => {
    res.json(this.taskService.listProjectTasks(Number(req.params.projectId), req.user));
  };

  listAssignees = (req, res) => {
    res.json(this.taskService.listAssignees(Number(req.params.projectId), req.user));
  };

  listMine = (req, res) => {
    res.json(this.taskService.listMyTasks(req.user));
  };

  getById = (req, res) => {
    res.json(this.taskService.getTask(Number(req.params.id), req.user));
  };

  changeStatus = (req, res) => {
    const { status } = req.body ?? {};
    res.json(
      this.taskService.changeStatus({ taskId: Number(req.params.id), status, user: req.user }),
    );
  };

  // FR8 US8-2: only the fields that were sent are passed on; an assigneeId becomes a number
  update = (req, res) => {
    const { title, description, priority, dueDate, assigneeId } = req.body ?? {};
    const changes = {
      title,
      description,
      priority,
      dueDate,
      assigneeId: assigneeId === undefined ? undefined : Number(assigneeId),
    };
    res.json(
      this.taskService.updateTask({ taskId: Number(req.params.id), changes, user: req.user }),
    );
  };

  // FR8 US8-3
  remove = (req, res) => {
    this.taskService.deleteTask(Number(req.params.id), req.user);
    res.status(NO_CONTENT).end();
  };

  // FR5: GET /api/tasks?priority=HIGH&status=TO_DO&sort=asc (all optional).
  // FR11 US11-2 adds q, page and pageSize. An empty value (the page's "All" option, a cleared
  // search box) means "not given"; the service checks the rest. The body stays an array of
  // tasks, as in FR5, and the number of matching tasks goes in the X-Total-Count header.
  filterTasks = (req, res) => {
    const { priority, status, sort, q, page, pageSize } = req.query;
    const optional = (value) => (value === '' ? undefined : value);
    // "abc" becomes NaN, which the service rejects with 400
    const optionalNumber = (value) => (optional(value) === undefined ? undefined : Number(value));
    const result = this.taskService.getTaskPage(
      {
        priority: optional(priority),
        status: optional(status),
        q,
        sort: optional(sort),
        page: optionalNumber(page),
        pageSize: optionalNumber(pageSize),
      },
      req.user,
    );
    res.set(TOTAL_COUNT_HEADER, String(result.total)).json(result.tasks);
  };

  getHistory = (req, res) => {
    res.json(this.taskService.getHistory(Number(req.params.id), req.user));
  };
}

module.exports = TaskController;
