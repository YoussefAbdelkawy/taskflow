// Opens the SQLite database and creates the tables from schema.sql.
// SQLite is built into Node.js (node:sqlite), so nobody needs to install a database server.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { NotificationType } = require('../../domain/enums');

const SCHEMA_FILE = path.join(__dirname, 'schema.sql');

// Columns added to a table after it was first created. CREATE TABLE IF NOT EXISTS skips a
// table that already exists, so an older database file gets these with ALTER TABLE instead.
// Fixed names, never user input.
const ADDED_COLUMNS = Object.freeze([
  { table: 'comments', column: 'edited_at', definition: 'TEXT' }, // FR10 US10-3
]);

function addMissingColumns(db) {
  // Imperative: check each column and add only the ones this file does not have yet
  for (const { table, column, definition } of ADDED_COLUMNS) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some((existing) => existing.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
}

// FR12: SQLite cannot change a CHECK, so a file created before a notification type existed
// gets a new notifications table, and the old rows are copied into it.
function allowNewNotificationTypes(db, schema) {
  const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'notifications'").get();
  // Declarative: is every type already in the table's CHECK?
  if (Object.values(NotificationType).every((type) => sql.includes(`'${type}'`))) return;

  // Imperative: rename, create the new table, copy, drop; all of it or nothing
  db.exec('BEGIN');
  try {
    db.exec('ALTER TABLE notifications RENAME TO old_notifications');
    db.exec(schema);
    db.exec(`INSERT INTO notifications (id, user_id, task_id, type, message, is_read, created_at)
      SELECT id, user_id, task_id, type, message, is_read, created_at FROM old_notifications`);
    db.exec('DROP TABLE old_notifications');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/**
 * @param {string} databasePath - a file path, or ':memory:' for a temporary database
 * @returns {DatabaseSync}
 * effects: opens (or creates) the database, turns on foreign keys, runs schema.sql, adds any
 *          column an older database file is missing and lets it store new notification types
 * modifies: the database file
 */
function createConnection(databasePath) {
  const db = new DatabaseSync(databasePath);
  db.exec('PRAGMA foreign_keys = ON;');
  const schema = fs.readFileSync(SCHEMA_FILE, 'utf8');
  db.exec(schema);
  addMissingColumns(db);
  allowNewNotificationTypes(db, schema);
  return db;
}

module.exports = { createConnection };
