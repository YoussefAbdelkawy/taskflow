const BaseRepository = require('./BaseRepository');
const { toRow, insertRow, updateRow, deleteRow } = require('./sqlHelpers');

const TABLE = 'notifications';
const NO_LIMIT = -1; // SQLite: a negative LIMIT returns every row
const COLUMNS = Object.freeze({
  userId: 'user_id',
  taskId: 'task_id',
  type: 'type',
  message: 'message',
  isRead: 'is_read',
  createdAt: 'created_at',
});

const toNotification = (row) =>
  row
    ? {
        id: row.id,
        userId: row.user_id,
        taskId: row.task_id,
        type: row.type,
        message: row.message,
        isRead: Boolean(row.is_read),
        createdAt: row.created_at,
      }
    : null;

class NotificationRepository extends BaseRepository {
  constructor(db) {
    super();
    this.db = db;
  }

  findById(id) {
    return toNotification(this.db.prepare('SELECT * FROM notifications WHERE id = ?').get(id));
  }

  findAll() {
    return this.db.prepare('SELECT * FROM notifications ORDER BY id').all().map(toNotification);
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
   * @param {number} userId
   * @param {{ limit?: number }} [options] - limit (FR12 US12-2): only the latest ones
   * @returns {object[]} the user's notifications, newest first
   * modifies: nothing
   */
  findByUser(userId, { limit = NO_LIMIT } = {}) {
    return this.db
      .prepare(
        'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?',
      )
      .all(userId, limit)
      .map(toNotification);
  }

  markRead(id) {
    return this.update(id, { isRead: true });
  }

  /**
   * FR12 US12-2 AC1
   * @param {number} userId
   * @returns {number} how many notifications changed from unread to read
   * modifies: the user's unread notifications
   */
  markAllRead(userId) {
    const { changes } = this.db
      .prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')
      .run(userId);
    return Number(changes);
  }

  exists({ userId, taskId, type }) {
    return Boolean(
      this.db
        .prepare(
          'SELECT 1 FROM notifications WHERE user_id = ? AND task_id = ? AND type = ? LIMIT 1',
        )
        .get(userId, taskId, type),
    );
  }
}

module.exports = NotificationRepository;
