const {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} = require('../errors/AppError');
const { Role } = require('../../domain/enums');
const { progressPercent } = require('../rules/projectProgress');

// FR10 US10-1: the longest name and description create and edit accept (after trimming)
const MAX_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 1000;
// FR10 US10-1: the only fields an edit may change (the start date stays)
const EDITABLE_FIELDS = Object.freeze(['name', 'description']);

/**
 * @param {{ name: string, description?: string }} fields
 * effects: throws ValidationError for the first field that is missing or invalid
 */
function checkProjectFields({ name, description = '' }) {
  // Imperative: one guard clause per rule, stop at the first problem
  if (typeof name !== 'string' || !name.trim()) {
    throw new ValidationError('Project name is required');
  }
  if (name.trim().length > MAX_NAME_LENGTH) {
    throw new ValidationError(`Project name must be at most ${MAX_NAME_LENGTH} characters`);
  }
  if (typeof description !== 'string') {
    throw new ValidationError('Project description must be text');
  }
  if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
    throw new ValidationError(
      `Project description must be at most ${MAX_DESCRIPTION_LENGTH} characters`,
    );
  }
}

// Declarative: "the editable fields that were sent", not a loop over the request body
const pickEdits = (changes) =>
  Object.fromEntries(
    EDITABLE_FIELDS.filter((field) => changes[field] !== undefined).map((field) => [
      field,
      changes[field],
    ]),
  );

const isPositiveWholeNumber = (value) => Number.isInteger(value) && value > 0;

class ProjectService {
  constructor({ projectRepository, userRepository, authorizationService }) {
    this.projectRepository = projectRepository;
    this.userRepository = userRepository;
    this.authorizationService = authorizationService;
  }

  /**
   * @param {{ name: string, description?: string }} input
   * @param {{ id: number }} user
   * @returns {object} the saved project
   * requires: user is logged in; name is 1–100 characters and description at most 1000
   *           (both after trimming)
   * effects: creates a project and makes its creator a MANAGER
   * modifies: projects and project_members
   */
  createProject({ name, description = '' }, user) {
    // Imperative: reject invalid fields before creating either project row.
    checkProjectFields({ name, description });

    const project = this.projectRepository.create({
      name: name.trim(),
      description: description.trim(),
      startDate: new Date().toISOString().split('T')[0],
    });
    this.projectRepository.addMember({
      projectId: project.id,
      userId: user.id,
      role: Role.MANAGER,
    });
    return project;
  }

  /**
   * @param {{ projectId: number, changes: { name?: string, description?: string } }} edit
   * @param {{ id: number }} user
   * @returns {object} the updated project
   * requires: user is logged in
   * effects: saves only the name and description that were sent, trimmed, and returns the
   *          project. Throws, in this order: NotFoundError if the project does not exist;
   *          ForbiddenError if user is not one of its managers; ValidationError if nothing
   *          editable was sent or a field breaks the create rules
   * modifies: the projects table
   */
  updateProject({ projectId, changes = {} }, user) {
    // Imperative: guard clauses in a fixed order (404, 403, 400), then save
    const project = this.#findProject(projectId);
    if (!this.authorizationService.isManager(user.id, projectId)) {
      throw new ForbiddenError('Only a project manager can change the project');
    }
    const edits = pickEdits(changes);
    if (Object.keys(edits).length === 0) {
      throw new ValidationError('Send a new name or description to update the project');
    }
    checkProjectFields({ ...project, ...edits });

    // Declarative: the same edits, each value trimmed
    const trimmed = Object.fromEntries(
      Object.entries(edits).map(([field, value]) => [field, value.trim()]),
    );
    return this.projectRepository.update(project.id, trimmed);
  }

  /**
   * @param {{ projectId: number, userId: number }} removal - who leaves which project
   * @param {{ id: number }} user - who asks
   * @returns {{ projectId: number, userId: number, unassignedTaskCount: number }}
   * requires: user is logged in
   * effects: in ONE transaction, unassigns the member's open (not Done) tasks in this project
   *          and removes the membership; if either write fails, neither is kept (NFR10).
   *          Throws, in this order: NotFoundError if the project does not exist;
   *          ForbiddenError if user is not one of its managers; ValidationError if userId is
   *          not a positive whole number; NotFoundError if userId is not a member;
   *          ConflictError if userId is the project's only manager
   * modifies: project_members and the assignee of the member's open tasks
   */
  removeMember({ projectId, userId }, user) {
    // Imperative: guard clauses in a fixed order (404, 403, 400, 404, 409), then one transaction
    this.#findProject(projectId);
    if (!this.authorizationService.isManager(user.id, projectId)) {
      throw new ForbiddenError('Only a project manager can remove members');
    }
    if (!isPositiveWholeNumber(userId)) {
      throw new ValidationError('User id must be a positive whole number');
    }
    const role = this.projectRepository.findMemberRole({ projectId, userId });
    if (!role) throw new NotFoundError(`User ${userId} is not a member of this project`);
    if (role === Role.MANAGER && this.projectRepository.countManagers(projectId) === 1) {
      throw new ConflictError(
        'A project needs at least one manager. Make someone else a manager first',
      );
    }

    const unassignedTaskCount = this.projectRepository.runInTransaction(() => {
      const count = this.projectRepository.unassignOpenTasks({ projectId, userId });
      this.projectRepository.removeMember({ projectId, userId });
      return count;
    });
    return { projectId, userId, unassignedTaskCount };
  }

  /**
   * @param {{ projectId: number, email: string, role: string }} membership
   * @param {{ id: number }} user
   * @returns {{ userId: number, name: string, email: string, role: string }} the added member
   * requires: user is logged in and is a project manager; email belongs to a user; role is valid
   * effects: adds the user to the project
   * modifies: project_members
   */
  addMember({ projectId, email, role }, user) {
    // Imperative: guard clauses in a fixed order (404, 403, 400, 409), then save
    const project = this.projectRepository.findById(projectId);
    if (!project) throw new NotFoundError(`Project ${projectId} not found`);
    if (!this.authorizationService.isManager(user.id, projectId)) {
      throw new ForbiddenError('Only a project manager can add members');
    }
    // Declarative: "is it one of the Role values?" instead of comparing each role
    if (!Object.values(Role).includes(role)) {
      throw new ValidationError('Role must be MANAGER or MEMBER');
    }
    if (typeof email !== 'string' || !email.trim()) {
      throw new ValidationError('Member email is required');
    }

    const member = this.userRepository.findByEmail(email.trim().toLowerCase());
    if (!member) throw new NotFoundError('User not found');
    if (this.projectRepository.findMemberRole({ projectId, userId: member.id })) {
      throw new ConflictError('User is already a project member');
    }

    this.projectRepository.addMember({ projectId, userId: member.id, role });
    return { userId: member.id, name: member.name, email: member.email, role };
  }

  /**
   * @param {{ id: number }} user
   * @returns {object[]} projects the user belongs to, each with the overview fields
   *          (taskCount, doneCount, openTaskCount, progress, members)
   * requires: user is logged in
   * effects: returns only projects of which the user is a member (US10-2 AC3: the same
   *          progress as the project overview)
   * modifies: nothing
   */
  listMyProjects(user) {
    // Declarative: each of my projects, with its overview
    return this.projectRepository.findByUser(user.id).map((project) => this.#withOverview(project));
  }

  /**
   * @param {number} projectId
   * @param {{ id: number }} user
   * @returns {object} the project
   * requires: user is logged in and belongs to the project
   * effects: returns the project or throws NotFoundError / ForbiddenError
   * modifies: nothing
   */
  getProject(projectId, user) {
    const project = this.#findProject(projectId);
    if (!this.authorizationService.isMember(user.id, projectId)) {
      throw new ForbiddenError('Only project members can view this project');
    }
    return project;
  }

  /**
   * @param {number} projectId
   * @param {{ id: number }} user
   * @returns {object} the project with taskCount, doneCount, openTaskCount, progress (0–100)
   *          and members ({ id, name, role, openTaskCount })
   * requires: user is logged in and belongs to the project
   * effects: returns the overview or throws NotFoundError / ForbiddenError (as getProject)
   * modifies: nothing
   */
  getOverview(projectId, user) {
    return this.#withOverview(this.getProject(projectId, user));
  }

  #findProject(projectId) {
    const project = this.projectRepository.findById(projectId);
    if (!project) throw new NotFoundError(`Project ${projectId} not found`);
    return project;
  }

  // US10-2: the counts come from the repository (SQL); the progress rule stays here
  #withOverview(project) {
    const { taskCount, doneCount } = this.projectRepository.findTaskCounts(project.id);
    const members = this.projectRepository
      .findMemberSummaries(project.id)
      .map(({ userId, name, role, openTaskCount }) => ({ id: userId, name, role, openTaskCount }));
    return {
      ...project,
      taskCount,
      doneCount,
      openTaskCount: taskCount - doneCount,
      progress: progressPercent({ doneCount, taskCount }),
      members,
    };
  }
}

module.exports = ProjectService;
