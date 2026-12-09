const {
  ValidationError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
} = require('../errors/AppError');
const { TaskStatus } = require('../../domain/enums');
const EventNames = require('../events/eventNames');

/**
 * FR6: managers add "task B depends on task A" edges.
 * A task is blocked while any prerequisite is not DONE.
 */
class DependencyService {
  /**
   * @param {object} deps
   * @param {object} deps.taskRepository
   * @param {object} deps.taskDependencyRepository
   * @param {import('./AuthorizationService')} deps.authorizationService
   */
  constructor({
    taskRepository,
    taskDependencyRepository,
    authorizationService,
    eventPublisher = null,
  }) {
    this.taskRepository = taskRepository;
    this.taskDependencyRepository = taskDependencyRepository;
    this.authorizationService = authorizationService;
    this.eventPublisher = eventPublisher;
  }

  /**
   * @param {{ taskId: number, dependsOnId: number, user: { id: number } }} input
   * @returns {{ taskId: number, dependsOnId: number }} the saved edge
   * requires: user is a manager of the task's project
   * effects: saves the edge; throws NotFoundError for a missing task,
   * ForbiddenError for a non-manager, ValidationError for a self-link or
   * tasks in different projects, ConflictError for a duplicate or a cycle
   * modifies: task_dependencies
   */
  addDependency({ taskId, dependsOnId, user }) {
    // Imperative: guard clauses first, then the write (Lab 2: fail fast)
    const task = this.#findTask(taskId);
    if (!this.authorizationService.isManager(user.id, task.projectId)) {
      throw new ForbiddenError('Only a project manager can add dependencies');
    }
    if (taskId === dependsOnId) {
      throw new ValidationError('A task cannot depend on itself');
    }
    const prerequisite = this.#findTask(dependsOnId);
    if (prerequisite.projectId !== task.projectId) {
      throw new ValidationError('Both tasks must belong to the same project');
    }
    const alreadyLinked = this.taskDependencyRepository
      .findPrerequisites(taskId)
      .some((existing) => existing.id === dependsOnId);
    if (alreadyLinked) {
      throw new ConflictError('Dependency already exists');
    }
    const dependency = this.taskDependencyRepository.runInTransaction(() => {
      // The cycle check and the insert run as one unit (NFR Data integrity).
      if (this.#wouldCreateCycle(taskId, dependsOnId)) {
        throw new ConflictError('Circular dependency');
      }
      return this.taskDependencyRepository.add({ taskId, dependsOnId });
    });
    this.#publishDependencyEvent({
      type: EventNames.DEPENDENCY_ADDED,
      task,
      dependency: prerequisite,
      actorId: user.id,
    });
    return dependency;
  }

  /**
   * @param {number} taskId
   * @returns {boolean} true when at least one prerequisite is not DONE
   * requires: nothing (a task with no prerequisites is never blocked)
   * effects: reads the task's prerequisites
   * modifies: nothing
   */
  isBlocked(taskId) {
    // Declarative: "is there at least one prerequisite that is not DONE?"
    return this.taskDependencyRepository
      .findPrerequisites(taskId)
      .some((task) => task.status !== TaskStatus.DONE);
  }

  /**
   * @param {number} taskId
   * @param {{ id: number }} user
   * @returns {{ prerequisites: object[], isBlocked: boolean }}
   * requires: user is logged in
   * effects: returns the prerequisites and the Blocked flag; throws NotFoundError
   * for a missing task and ForbiddenError for a non-member
   * modifies: nothing
   */
  getDependencies(taskId, user) {
    const task = this.#findTask(taskId);
    if (!this.authorizationService.isMember(user.id, task.projectId)) {
      throw new ForbiddenError('Only project members can see task dependencies');
    }
    const prerequisites = this.taskDependencyRepository.findPrerequisites(taskId);
    return {
      prerequisites,
      isBlocked: prerequisites.some((prerequisite) => prerequisite.status !== TaskStatus.DONE),
    };
  }

  /**
   * @param {{ taskId: number, user: { id: number } }} query
   * @returns {{ id: number, title: string, status: string }[]} eligible prerequisites
   * requires: user is a manager of the task's project
   * effects: returns same-project tasks excluding existing links, Done tasks (they never block)
   *          and any choice that closes a cycle
   * modifies: nothing
   */
  listCandidates(taskId, user) {
    const task = this.#findTask(taskId);
    if (!this.authorizationService.isManager(user.id, task.projectId)) {
      throw new ForbiddenError('Only a project manager can manage dependencies');
    }

    const existing = new Set(
      this.taskDependencyRepository.findPrerequisites(taskId).map(({ id }) => id),
    );
    return this.taskRepository
      .findByProject(task.projectId)
      .filter(
        (candidate) =>
          candidate.id !== taskId &&
          candidate.status !== TaskStatus.DONE &&
          !existing.has(candidate.id) &&
          !this.#wouldCreateCycle(taskId, candidate.id),
      )
      .map(({ id, title, status }) => ({ id, title, status }));
  }

  /**
   * @param {{ taskId: number, dependsOnId: number, user: { id: number } }} input
   * @returns {{ taskId: number, dependsOnId: number }}
   * requires: user is a manager and both tasks belong to the same project
   * effects: removes the dependency; throws NotFoundError if either task or the link is missing
   * modifies: task_dependencies and publishes DEPENDENCY_REMOVED
   */
  removeDependency({ taskId, dependsOnId, user }) {
    const task = this.#findTask(taskId);
    if (!this.authorizationService.isManager(user.id, task.projectId)) {
      throw new ForbiddenError('Only a project manager can remove dependencies');
    }
    if (taskId === dependsOnId) {
      throw new ValidationError('A task cannot depend on itself');
    }
    const prerequisite = this.#findTask(dependsOnId);
    if (prerequisite.projectId !== task.projectId) {
      throw new ValidationError('Both tasks must belong to the same project');
    }
    if (!this.taskDependencyRepository.remove({ taskId, dependsOnId })) {
      throw new NotFoundError('Dependency not found');
    }
    this.#publishDependencyEvent({
      type: EventNames.DEPENDENCY_REMOVED,
      task,
      dependency: prerequisite,
      actorId: user.id,
    });
    return { taskId, dependsOnId };
  }

  #findTask(taskId) {
    const task = this.taskRepository.findById(taskId);
    if (!task) throw new NotFoundError(`Task ${taskId} not found`);
    return task;
  }

  // Walks from the would-be prerequisite back through its own prerequisites.
  // If that walk reaches taskId, adding the edge would close a cycle.
  #wouldCreateCycle(taskId, dependsOnId) {
    const visited = new Set();
    const pending = [dependsOnId];
    while (pending.length > 0) {
      const currentId = pending.pop();
      if (currentId === taskId) return true;
      if (visited.has(currentId)) continue;
      visited.add(currentId);
      const prerequisites = this.taskDependencyRepository.findPrerequisites(currentId);
      pending.push(...prerequisites.map((task) => task.id));
    }
    return false;
  }

  #publishDependencyEvent({ type, task, dependency, actorId }) {
    this.eventPublisher?.publish({
      type,
      task,
      dependency,
      actorId,
      occurredAt: new Date().toISOString(),
    });
  }
}

module.exports = DependencyService;
