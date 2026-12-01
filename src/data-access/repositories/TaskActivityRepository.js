const BaseRepository = require('./BaseRepository');
const { toRow, insertRow } = require('./sqlHelpers');

const TABLE = 'task_activities';
const COLUMNS = Object.freeze({
  projectId: 'project_id',
  taskId: 'task_id',
  actorId: 'actor_id',
  actorName: 'actor_name',
  summary: 'summary',
  occurredAt: 'occurred_at',
});

const toActivity = (row) =>
  row
    ? {
        id: row.id,
        projectId: row.project_id,
        taskId: row.task_id,
        actorId: row.actor_id,
        actorName: row.actor_name,
        summary: row.summary,
        occurredAt: row.occurred_at,
      }
    : null;

/** Persistent project/task activity entries. */
class TaskActivityRepository extends BaseRepository {
  constructor(db) {
    super();
    this.db = db;
  }

  findById(id) {
    return toActivity(this.db.prepare('SELECT * FROM task_activities WHERE id = ?').get(id));
  }

  findAll() {
    return this.db.prepare('SELECT * FROM task_activities ORDER BY id').all().map(toActivity);
  }

  create(data) {
    return this.findById(insertRow(this.db, { table: TABLE, row: toRow(data, COLUMNS) }));
  }

  /**
   * @param {{ projectId: number, limit: number, offset: number }} query
   * @returns {object[]} newest activity first
   * modifies: nothing
   */
  findByProject({ projectId, limit, offset }) {
    return this.#find(
      'SELECT * FROM task_activities WHERE project_id = ? ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?',
      [projectId, limit, offset],
    );
  }

  /**
   * @param {{ taskId: number, limit: number, offset: number }} query
   * @returns {object[]} newest activity first
   * modifies: nothing
   */
  findByTask({ taskId, limit, offset }) {
    return this.#find(
      'SELECT * FROM task_activities WHERE task_id = ? ORDER BY occurred_at DESC, id DESC LIMIT ? OFFSET ?',
      [taskId, limit, offset],
    );
  }

  #find(sql, parameters) {
    return this.db
      .prepare(sql)
      .all(...parameters)
      .map(toActivity);
  }
}

module.exports = TaskActivityRepository;
