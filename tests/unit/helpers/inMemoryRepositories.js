// InMemoryRepository plus the few feature queries the services need, so unit tests
// run without SQLite. They behave like the real repositories (copies, null when missing).
const InMemoryRepository = require('../../../src/data-access/repositories/InMemoryRepository');

class InMemoryUserRepository extends InMemoryRepository {
  findByEmail(email) {
    return this.findAll().find((user) => user.email === email) ?? null;
  }
}

class InMemoryProjectRepository extends InMemoryRepository {
  constructor(initialItems = []) {
    super(initialItems);
    this.members = [];
  }

  addMember(member) {
    this.members.push({ ...member });
    return { ...member };
  }

  findMembers(projectId) {
    return this.members.filter((member) => member.projectId === projectId);
  }

  findMemberRole({ projectId, userId }) {
    const member = this.members.find((m) => m.projectId === projectId && m.userId === userId);
    return member ? member.role : null;
  }
}

class InMemoryTaskRepository extends InMemoryRepository {
  findByProject(projectId) {
    return this.findAll().filter((task) => task.projectId === projectId);
  }

  findLatestByRecurrence(recurrenceId) {
    const instances = this.findAll().filter((task) => task.recurrenceId === recurrenceId);
    instances.sort((a, b) => b.dueDate.localeCompare(a.dueDate));
    return instances[0] ?? null;
  }

  findByRecurrenceAndDueDate({ recurrenceId, dueDate }) {
    const isMatch = (task) => task.recurrenceId === recurrenceId && task.dueDate === dueDate;
    return this.findAll().find(isMatch) ?? null;
  }

  // Like TaskRepository.findTasks: a filter that is undefined is not applied.
  // FR11: titleContains matches anywhere in the title, ignoring case (includes() is literal,
  // like the escaped LIKE in SQLite).
  findTasks({ assigneeId, priority, status, titleContains }) {
    const filter = Object.entries({ assigneeId, priority, status }).filter(
      ([, value]) => value !== undefined,
    );
    const hasTitle = (task) =>
      titleContains === undefined || task.title.toLowerCase().includes(titleContains.toLowerCase());
    return this.findAll().filter(
      (task) => filter.every(([field, value]) => task[field] === value) && hasTitle(task),
    );
  }
}

class InMemoryRecurrenceRuleRepository extends InMemoryRepository {
  findActive() {
    return this.findAll().filter((rule) => rule.isActive);
  }
}

// FR12: newest first, like NotificationRepository (ids grow with time in these tests)
class InMemoryNotificationRepository extends InMemoryRepository {
  create(data) {
    return super.create({ isRead: false, ...data });
  }

  findByUser(userId, { limit } = {}) {
    return this.findAll()
      .filter((notification) => notification.userId === userId)
      .reverse()
      .slice(0, limit);
  }

  exists({ userId, taskId, type }) {
    return this.findByUser(userId).some((item) => item.taskId === taskId && item.type === type);
  }

  markAllRead(userId) {
    const unread = this.findByUser(userId).filter(({ isRead }) => !isRead);
    unread.forEach(({ id }) => this.update(id, { isRead: true }));
    return unread.length;
  }
}

class InMemoryNotificationPreferenceRepository {
  constructor() {
    this.choices = new Map(); // user id -> Map of type -> isEnabled
  }

  findByUser(userId) {
    return [...(this.choices.get(userId) ?? [])].map(([type, isEnabled]) => ({ type, isEnabled }));
  }

  saveAll(userId, choices) {
    const saved = this.choices.get(userId) ?? new Map();
    choices.forEach(({ type, isEnabled }) => saved.set(type, isEnabled));
    this.choices.set(userId, saved);
  }
}

module.exports = {
  InMemoryUserRepository,
  InMemoryProjectRepository,
  InMemoryTaskRepository,
  InMemoryRecurrenceRuleRepository,
  InMemoryNotificationRepository,
  InMemoryNotificationPreferenceRepository,
};
