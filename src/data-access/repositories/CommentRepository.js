const BaseRepository = require('./BaseRepository');
const { toRow, insertRow, updateRow, deleteRow } = require('./sqlHelpers');

const TABLE = 'comments';
// FR10 US10-3: the only columns an edit writes
const EDIT_COLUMNS = Object.freeze({ content: 'content', editedAt: 'edited_at' });
const SELECT_WITH_AUTHOR = `SELECT c.id, c.task_id, c.user_id, c.content, c.created_at, c.edited_at, u.name
   FROM comments c
   JOIN users u ON u.id = c.user_id`;

const toComment = (row) =>
  row
    ? {
        id: row.id,
        taskId: row.task_id,
        userId: row.user_id,
        content: row.content,
        createdAt: row.created_at,
        editedAt: row.edited_at ?? null,
        name: row.name,
      }
    : null;

/** Comments in SQLite. Reads include the author's display name. */
class CommentRepository extends BaseRepository {
  constructor(db) {
    super();
    this.db = db;
  }

  create(comment) {
    const id = insertRow(this.db, {
      table: TABLE,
      row: {
        task_id: comment.taskId,
        user_id: comment.userId,
        content: comment.content,
        created_at: comment.createdAt,
      },
    });
    return this.findById(id);
  }

  /** @param {number} taskId @returns {object[]} comments oldest first, with author names */
  findByTask(taskId) {
    return this.db
      .prepare(`${SELECT_WITH_AUTHOR} WHERE c.task_id = ? ORDER BY c.created_at, c.id`)
      .all(taskId)
      .map(toComment);
  }

  /**
   * @param {number} id
   * @returns {object | null} the comment with its author's name, or null
   */
  findById(id) {
    return toComment(this.db.prepare(`${SELECT_WITH_AUTHOR} WHERE c.id = ?`).get(id));
  }

  /**
   * FR10 US10-3
   * @param {number} id
   * @param {{ content?: string, editedAt?: string }} changes
   * @returns {object | null} the updated comment, or null if the id does not exist
   * modifies: the comment with this id
   */
  update(id, changes) {
    const found = updateRow(this.db, { table: TABLE, id, row: toRow(changes, EDIT_COLUMNS) });
    return found ? this.findById(id) : null;
  }

  /**
   * FR10 US10-3
   * @param {number} id
   * @returns {boolean} true if the comment existed
   * modifies: comments
   */
  delete(id) {
    return deleteRow(this.db, { table: TABLE, id });
  }
}

module.exports = CommentRepository;
