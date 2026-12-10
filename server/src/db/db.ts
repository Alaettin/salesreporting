import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type DB = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS imports (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  filename TEXT NOT NULL,
  imported_at TEXT NOT NULL,
  rows_ok INTEGER NOT NULL,
  rows_error INTEGER NOT NULL,
  errors TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS opportunities (
  opty_id TEXT PRIMARY KEY,
  opty_name TEXT NOT NULL,
  account_name TEXT NOT NULL,
  responsible TEXT,
  status TEXT,
  currency TEXT,
  create_date TEXT,
  close_date TEXT,
  probability INTEGER,
  revenue REAL,
  expected_revenue REAL,
  active INTEGER NOT NULL DEFAULT 1,
  import_id INTEGER REFERENCES imports(id)
);
CREATE TABLE IF NOT EXISTS scorecards (
  id INTEGER PRIMARY KEY,
  raw_name TEXT NOT NULL,
  account_name TEXT NOT NULL,
  opty_id_hint TEXT,
  responsible TEXT,
  scored_at TEXT NOT NULL,
  scores TEXT NOT NULL,
  grade INTEGER NOT NULL,
  opty_id TEXT,
  match_status TEXT NOT NULL DEFAULT 'no_candidate',
  candidates TEXT NOT NULL DEFAULT '[]',
  import_id INTEGER REFERENCES imports(id),
  UNIQUE (raw_name, account_name, scored_at)
);
CREATE TABLE IF NOT EXISTS scorecard_criteria (
  id INTEGER PRIMARY KEY,
  scorecard_id INTEGER NOT NULL REFERENCES scorecards(id) ON DELETE CASCADE,
  component TEXT,
  criterion TEXT NOT NULL,
  rating TEXT,
  comment TEXT,
  next_action TEXT
);
CREATE TABLE IF NOT EXISTS match_rules (
  raw_name TEXT NOT NULL,
  account_name TEXT NOT NULL,
  opty_id TEXT NOT NULL,
  PRIMARY KEY (raw_name, account_name)
);
CREATE TABLE IF NOT EXISTS flags (
  opty_id TEXT PRIMARY KEY,
  strategically_important INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
`;

export function openDb(file: string): DB {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  return db;
}

export function getSetting<T>(db: DB, key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? (JSON.parse(row.value) as T) : fallback;
}

export function setSetting(db: DB, key: string, value: unknown): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    JSON.stringify(value),
  );
}
