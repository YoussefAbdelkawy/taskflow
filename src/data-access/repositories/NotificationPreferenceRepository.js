/**
 * FR12 US12-1: which notification types a user turned on or off.
 * Not a BaseRepository: a choice is found by user and type, so it has no id of its own.
 */
class NotificationPreferenceRepository {
  constructor(db) {
    this.db = db;
  }

  /**
   * @param {number} userId
   * @returns {{ type: string, isEnabled: boolean }[]} only the choices the user has saved
   * modifies: nothing
   */
  findByUser(userId) {
    return this.db
      .prepare(
        'SELECT type, is_enabled FROM notification_preferences WHERE user_id = ? ORDER BY type',
      )
      .all(userId)
      .map((row) => ({ type: row.type, isEnabled: Boolean(row.is_enabled) }));
  }

  /**
   * @param {number} userId
   * @param {{ type: string, isEnabled: boolean }[]} choices
   * effects: saves every choice, replacing the user's earlier choice for the same type;
   *          if one fails, none is saved
   * modifies: notification_preferences
   */
  saveAll(userId, choices) {
    const upsert = this.db.prepare(
      `INSERT INTO notification_preferences (user_id, type, is_enabled) VALUES (?, ?, ?)
       ON CONFLICT (user_id, type) DO UPDATE SET is_enabled = excluded.is_enabled`,
    );
    this.db.exec('BEGIN');
    try {
      choices.forEach(({ type, isEnabled }) => upsert.run(userId, type, Number(isEnabled)));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

module.exports = NotificationPreferenceRepository;
