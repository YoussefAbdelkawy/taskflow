// FR10 (US10-3): editing and deleting comments in SQLite, and the edited_at column.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createConnection } = require('../../../src/data-access/database/connection');
const CommentRepository = require('../../../src/data-access/repositories/CommentRepository');
const { createRepositories, projectData, taskData, userData } = require('./helpers');

describe('CommentRepository FR10', () => {
  let comments;
  let comment;

  beforeEach(() => {
    const { db, users, projects, tasks } = createRepositories();
    comments = new CommentRepository(db);
    const karim = users.create({ ...userData('karim@taskflow.test'), name: 'Karim' });
    const project = projects.create(projectData());
    const task = tasks.create(taskData({ projectId: project.id, assigneeId: karim.id }));
    comment = comments.create({
      taskId: task.id,
      userId: karim.id,
      content: 'First draft is up',
      createdAt: '2026-11-05T09:00:00.000Z',
    });
  });

  it('US10-3 AC2 a new comment has editedAt null', () => {
    expect(comment.editedAt).toBeNull();
    expect(comments.findById(comment.id)).toEqual(comment);
  });

  it('US10-3 findById returns null for a comment that does not exist', () => {
    expect(comments.findById(999)).toBeNull();
  });

  it('US10-3 update saves the new content and editedAt and returns the comment with its author', () => {
    const updated = comments.update(comment.id, {
      content: 'Second draft is up',
      editedAt: '2026-11-06T10:00:00.000Z',
    });

    expect(updated).toEqual({
      ...comment,
      content: 'Second draft is up',
      editedAt: '2026-11-06T10:00:00.000Z',
    });
    expect(comments.findByTask(comment.taskId)).toEqual([updated]);
    expect(comments.update(999, { content: 'x' })).toBeNull();
  });

  it('US10-3 delete removes the comment and says whether it existed', () => {
    expect(comments.delete(comment.id)).toBe(true);
    expect(comments.delete(comment.id)).toBe(false);
    expect(comments.findByTask(comment.taskId)).toEqual([]);
  });

  it('US10-3 an existing database file without edited_at gets the column when it is opened', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskflow-fr10-'));
    const file = path.join(dir, 'old.db');
    // The comments table as Milestone 2 created it
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL)`);
    old.close();

    const columnsOf = (db) =>
      db
        .prepare('PRAGMA table_info(comments)')
        .all()
        .map((column) => column.name);
    try {
      const first = createConnection(file);
      expect(columnsOf(first)).toContain('edited_at');
      first.close();
      const second = createConnection(file); // opening again does not add it twice
      expect(columnsOf(second).filter((name) => name === 'edited_at')).toHaveLength(1);
      second.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
