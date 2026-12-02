const BaseRepository = require('./BaseRepository');
const { toRow, insertRow, updateRow, deleteRow, likePattern } = require('./sqlHelpers');
const { Role, TaskStatus } = require('../../domain/enums');

const TABLE = 'projects';
const COLUMNS = Object.freeze({
  name: 'name',
  description: 'description',
  startDate: 'start_date',
});

const toProject = (row) =>
  row
    ? { id: row.id, name: row.name, description: row.description, startDate: row.start_date }
    : null;

const toMember = (row) => ({
  userId: row.user_id,
  name: row.name,
  email: row.email,
  role: row.project_role,
});

/** Projects and their members (project_members) in SQLite. */
class ProjectRepository extends BaseRepository {
  constructor(db) {
    super();
    this.db = db;
  }

  findById(id) {
    return toProject(this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id));
  }

  findAll() {
    return this.db.prepare('SELECT * FROM projects ORDER BY id').all().map(toProject);
  }

  create(data) {
    return this.findById(insertRow(this.db, { table: TABLE, row: toRow(data, COLUMNS) }));
  }

  update(id, changes) {
    const found = updateRow(this.db, { table: TABLE, id, row: toRow(changes, COLUMNS) });
    return found ? this.findById(id) : null;
  }

  delete(id) {
    return deleteRow(this.db, { table: TABLE, id });
  }

  /**
   * @param {{ projectId: number, userId: number, role: string }} member
   * @returns {{ projectId: number, userId: number, role: string }}
   * modifies: project_members
   */
  addMember({ projectId, userId, role }) {
    this.db
      .prepare('INSERT INTO project_members (project_id, user_id, project_role) VALUES (?, ?, ?)')
      .run(projectId, userId, role);
    return { projectId, userId, role };
  }

  /**
   * @param {number} projectId
   * @returns {{ userId: number, name: string, email: string, role: string }[]}
   */
  findMembers(projectId) {
    return this.db
      .prepare(
        `SELECT pm.user_id, u.name, u.email, pm.project_role
         FROM project_members pm
         JOIN users u ON u.id = pm.user_id
         WHERE pm.project_id = ?
         ORDER BY u.id`,
      )
      .all(projectId)
      .map(toMember);
  }

  /**
   * @param {{ projectId: number, userId: number }} membership
   * @returns {'MANAGER' | 'MEMBER' | null}
   */
  findMemberRole({ projectId, userId }) {
    const row = this.db
      .prepare('SELECT project_role FROM project_members WHERE project_id = ? AND user_id = ?')
      .get(projectId, userId);
    return row ? row.project_role : null;
  }

  /**
   * FR10 US10-1
   * @param {{ projectId: number, userId: number }} membership
   * @returns {boolean} true if the membership existed
   * modifies: project_members
   */
  removeMember({ projectId, userId }) {
    return (
      this.db
        .prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?')
        .run(projectId, userId).changes > 0
    );
  }

  /**
   * FR10 US10-1 AC3
   * @param {number} projectId
   * @returns {number} how many MANAGER members the project has
   */
  countManagers(projectId) {
    return this.db
      .prepare(
        'SELECT COUNT(*) AS count FROM project_members WHERE project_id = ? AND project_role = ?',
      )
      .get(projectId, Role.MANAGER).count;
  }

  /**
   * FR10 US10-1 AC2: part of removing a member, so it lives with the membership queries.
   * @param {{ projectId: number, userId: number }} membership
   * @returns {number} how many tasks were unassigned
   * effects: sets assignee_id to NULL on this user's tasks in this project that are not DONE
   * modifies: tasks
   */
  unassignOpenTasks({ projectId, userId }) {
    return Number(
      this.db
        .prepare(
          `UPDATE tasks SET assignee_id = NULL
           WHERE project_id = ? AND assignee_id = ? AND status <> ?`,
        )
        .run(projectId, userId, TaskStatus.DONE).changes,
    );
  }

  /**
   * FR10 NFR10: every repository built on the same connection writes inside this transaction.
   * @param {() => any} work
   * @returns {any} whatever `work` returns
   * requires: work runs synchronously and does not start its own transaction
   * effects: runs work inside BEGIN/COMMIT; rolls back every write and rethrows on error
   * modifies: the database transaction state
   */
  runInTransaction(work) {
    this.db.exec('BEGIN');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /**
   * FR10 US10-2 AC1
   * @param {number} projectId
   * @returns {{ taskCount: number, doneCount: number }} all tasks and the DONE ones
   */
  findTaskCounts(projectId) {
    // Declarative: one aggregate query instead of loading every task and counting in JS
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS task_count,
                COALESCE(SUM(CASE WHEN status = ? THEN 1 ELSE 0 END), 0) AS done_count
         FROM tasks WHERE project_id = ?`,
      )
      .get(TaskStatus.DONE, projectId);
    return { taskCount: row.task_count, doneCount: row.done_count };
  }

  /**
   * FR10 US10-2 AC2
   * @param {number} projectId
   * @returns {{ userId: number, name: string, role: string, openTaskCount: number }[]}
   *          every member, ordered by user id, with how many of this project's tasks that are
   *          not DONE are assigned to them
   */
  findMemberSummaries(projectId) {
    return this.db
      .prepare(
        `SELECT pm.user_id, u.name, pm.project_role, COUNT(t.id) AS open_task_count
         FROM project_members pm
         JOIN users u ON u.id = pm.user_id
         LEFT JOIN tasks t
           ON t.project_id = pm.project_id AND t.assignee_id = pm.user_id AND t.status <> ?
         WHERE pm.project_id = ?
         GROUP BY pm.user_id
         ORDER BY u.id`,
      )
      .all(TaskStatus.DONE, projectId)
      .map((row) => ({
        userId: row.user_id,
        name: row.name,
        role: row.project_role,
        openTaskCount: row.open_task_count,
      }));
  }

  /**
   * @param {number} userId
   * @returns {object[]} the projects this user is a member of
   */
  findByUser(userId) {
    return this.db
      .prepare(
        `SELECT p.* FROM projects p
         JOIN project_members pm ON pm.project_id = p.id
         WHERE pm.user_id = ?
         ORDER BY p.id`,
      )
      .all(userId)
      .map(toProject);
  }

  /**
   * FR11 US11-1: the project half of the command palette search.
   * @param {{ userId: number, text: string, limit: number }} criteria
   * @returns {{ id: number, name: string }[]} at most `limit` projects userId belongs to whose
   *          name contains text (case-insensitive, % and _ literal), in name order
   * modifies: nothing
   */
  searchByName({ userId, text, limit }) {
    return this.db
      .prepare(
        `SELECT p.id, p.name FROM projects p
         JOIN project_members pm ON pm.project_id = p.id
         WHERE pm.user_id = ? AND p.name LIKE ? ESCAPE '\\'
         ORDER BY p.name, p.id
         LIMIT ?`,
      )
      .all(userId, likePattern(text), limit)
      .map((row) => ({ id: row.id, name: row.name }));
  }
}

module.exports = ProjectRepository;
