// FR10: an in-memory stand-in for ProjectRepository's membership and aggregate queries, so
// ProjectService runs in unit tests without SQLite (Repository + Dependency Injection).
// It reads tasks from an InMemoryTaskRepository and user names from a plain list.
const { InMemoryProjectRepository } = require('./inMemoryRepositories');
const { Role, TaskStatus } = require('../../../src/domain/enums');

class InMemoryProjectRepositoryWithTasks extends InMemoryProjectRepository {
  /**
   * @param {{ users: { id: number, name: string }[], taskRepository: object }} deps
   */
  constructor({ users, taskRepository }) {
    super();
    this.users = users;
    this.taskRepository = taskRepository;
    // How many runInTransaction calls are open right now (tests read it inside a write)
    this.openTransactions = 0;
  }

  #nameOf(userId) {
    return this.users.find((user) => user.id === userId)?.name ?? '';
  }

  #tasksOf(projectId) {
    return this.taskRepository.findAll().filter((task) => task.projectId === projectId);
  }

  findByUser(userId) {
    const projectIds = this.members
      .filter((member) => member.userId === userId)
      .map((member) => member.projectId);
    return this.findAll().filter((project) => projectIds.includes(project.id));
  }

  removeMember({ projectId, userId }) {
    const before = this.members.length;
    this.members = this.members.filter(
      (member) => !(member.projectId === projectId && member.userId === userId),
    );
    return this.members.length < before;
  }

  countManagers(projectId) {
    return this.members.filter(
      (member) => member.projectId === projectId && member.role === Role.MANAGER,
    ).length;
  }

  findTaskCounts(projectId) {
    const tasks = this.#tasksOf(projectId);
    return {
      taskCount: tasks.length,
      doneCount: tasks.filter((task) => task.status === TaskStatus.DONE).length,
    };
  }

  findMemberSummaries(projectId) {
    const openTasks = this.#tasksOf(projectId).filter((task) => task.status !== TaskStatus.DONE);
    return this.members
      .filter((member) => member.projectId === projectId)
      .map(({ userId, role }) => ({
        userId,
        name: this.#nameOf(userId),
        role,
        openTaskCount: openTasks.filter((task) => task.assigneeId === userId).length,
      }));
  }

  unassignOpenTasks({ projectId, userId }) {
    const open = this.#tasksOf(projectId).filter(
      (task) => task.assigneeId === userId && task.status !== TaskStatus.DONE,
    );
    open.forEach((task) => this.taskRepository.update(task.id, { assigneeId: null }));
    return open.length;
  }

  runInTransaction(work) {
    this.openTransactions += 1;
    try {
      return work();
    } finally {
      this.openTransactions -= 1;
    }
  }
}

module.exports = { InMemoryProjectRepositoryWithTasks };
