const CREATED = 201;

/** HTTP in, JSON out for projects, their membership and their overview (FR4, FR10). */
class ProjectController {
  constructor({ projectService }) {
    this.projectService = projectService;
  }

  create = (req, res) => {
    const { name, description } = req.body ?? {};
    const project = this.projectService.createProject({ name, description }, req.user);
    res.status(CREATED).json(project);
  };

  listMine = (req, res) => {
    res.json(this.projectService.listMyProjects(req.user));
  };

  getById = (req, res) => {
    res.json(this.projectService.getProject(Number(req.params.id), req.user));
  };

  addMember = (req, res) => {
    const { email, role } = req.body ?? {};
    const member = this.projectService.addMember(
      { projectId: Number(req.params.id), email, role },
      req.user,
    );
    res.status(CREATED).json(member);
  };

  // FR10 US10-1: only the name and description in the body are used
  update = (req, res) => {
    const { name, description } = req.body ?? {};
    const project = this.projectService.updateProject(
      { projectId: Number(req.params.id), changes: { name, description } },
      req.user,
    );
    res.json(project);
  };

  // FR10 US10-1: 200 with how many open tasks were unassigned, so the page can say so
  removeMember = (req, res) => {
    const removal = this.projectService.removeMember(
      { projectId: Number(req.params.id), userId: Number(req.params.userId) },
      req.user,
    );
    res.json(removal);
  };

  // FR10 US10-2
  getOverview = (req, res) => {
    res.json(this.projectService.getOverview(Number(req.params.id), req.user));
  };
}

module.exports = ProjectController;
