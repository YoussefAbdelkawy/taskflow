// FR12 in SQLite: preferences, "latest n", "mark all as read", and upgrading a Milestone 2 file.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createConnection } = require('../../../src/data-access/database/connection');
const NotificationRepository = require('../../../src/data-access/repositories/NotificationRepository');
const NotificationPreferenceRepository = require('../../../src/data-access/repositories/NotificationPreferenceRepository');
const { NotificationType } = require('../../../src/domain/enums');
const { createRepositories, projectData, taskData, userData } = require('./helpers');

describe('FR12 repositories', () => {
  let db;
  let notifications;
  let preferences;
  let karim;
  let omar;
  let task;

  beforeEach(() => {
    const repositories = createRepositories();
    ({ db } = repositories);
    notifications = new NotificationRepository(db);
    preferences = new NotificationPreferenceRepository(db);
    karim = repositories.users.create(userData('karim@taskflow.test'));
    omar = repositories.users.create(userData('omar@taskflow.test'));
    const project = repositories.projects.create(projectData());
    task = repositories.tasks.create(taskData({ projectId: project.id, assigneeId: karim.id }));
  });

  const save = (userId, day, type = 'ASSIGNED') =>
    notifications.create({
      userId,
      taskId: task.id,
      type,
      message: `Message ${day}`,
      createdAt: `2026-12-0${day}T10:00:00.000Z`,
    });

  it('NFR12 the notifications table accepts every NotificationType and nothing else', () => {
    for (const type of Object.values(NotificationType)) {
      expect(save(karim.id, 1, type).type).toBe(type);
    }
    expect(() => save(karim.id, 1, 'UNKNOWN')).toThrow(/CHECK/);
  });

  it('US12-2 findByUser with a limit returns the latest ones, newest first', () => {
    [1, 3, 2].forEach((day) => save(karim.id, day));

    const messages = (options) =>
      notifications.findByUser(karim.id, options).map(({ message }) => message);
    expect(messages({ limit: 2 })).toEqual(['Message 3', 'Message 2']);
    expect(messages()).toHaveLength(3);
  });

  it('US12-2 AC1 markAllRead changes only my unread notifications and counts them', () => {
    save(karim.id, 1);
    save(karim.id, 2);
    notifications.markRead(save(karim.id, 3).id);
    const other = save(omar.id, 1);

    expect(notifications.markAllRead(karim.id)).toBe(2);
    expect(notifications.markAllRead(karim.id)).toBe(0);
    expect(notifications.findByUser(karim.id).every(({ isRead }) => isRead)).toBe(true);
    expect(notifications.findById(other.id).isRead).toBe(false);
  });

  it('US12-1 saves choices per user, and saving again replaces the old choice', () => {
    expect(preferences.findByUser(karim.id)).toEqual([]);

    preferences.saveAll(karim.id, [
      { type: 'DUE_SOON', isEnabled: false },
      { type: 'COMMENTED', isEnabled: false },
    ]);
    preferences.saveAll(karim.id, [{ type: 'COMMENTED', isEnabled: true }]);

    expect(preferences.findByUser(karim.id)).toEqual([
      { type: 'COMMENTED', isEnabled: true },
      { type: 'DUE_SOON', isEnabled: false },
    ]);
    expect(preferences.findByUser(omar.id)).toEqual([]);
  });

  it('US12-1 saveAll is atomic: if one choice fails, none is saved', () => {
    const choices = [
      { type: 'DUE_SOON', isEnabled: false },
      { type: null, isEnabled: false },
    ];

    expect(() => preferences.saveAll(karim.id, choices)).toThrow();
    expect(preferences.findByUser(karim.id)).toEqual([]);
  });

  it('US12-3 a Milestone 2 database file is upgraded when opened and keeps its notifications', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskflow-fr12-'));
    const file = path.join(dir, 'old.db');
    try {
      // Go back to the Milestone 2 table, which only allows three types
      const old = createConnection(file);
      old.exec(`DROP TABLE notifications;
        CREATE TABLE notifications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
          type TEXT NOT NULL CHECK (type IN ('ASSIGNED', 'DUE_SOON', 'OVERDUE')),
          message TEXT NOT NULL,
          is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
          created_at TEXT NOT NULL);
        INSERT INTO users VALUES (1, 'Karim', 'karim@taskflow.test', 'x:y');
        INSERT INTO notifications VALUES (5, 1, NULL, 'ASSIGNED', 'Old one', 1, '2026-11-10');`);
      old.close();

      for (let opened = 1; opened <= 2; opened += 1) createConnection(file).close();
      const upgraded = createConnection(file);
      const repository = new NotificationRepository(upgraded);
      expect(repository.findAll()).toEqual([
        expect.objectContaining({ id: 5, message: 'Old one', isRead: true }),
      ]);
      const added = repository.create({
        userId: 1,
        type: 'COMMENTED',
        message: 'New one',
        createdAt: '2026-12-06',
      });
      expect(added).toMatchObject({ id: 6, type: 'COMMENTED' });
      upgraded.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
