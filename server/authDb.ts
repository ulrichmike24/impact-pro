import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface AuthUserRow {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  password_hash: string;
  password_salt: string;
  totp_secret: string;
  totp_enabled: number;
  recovery_hashes_json: string;
  google_uid: string | null;
  google_email: string | null;
  failed_attempts: number;
  locked_until: number;
  token_version: number;
  created_at: string;
  updated_at: string;
}

let dbInstance: DatabaseSync | null = null;

export function getAuthDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dataDir =
    process.env.AUTH_DB_DIR?.trim() ||
    (process.env.VERCEL ? '/tmp/impact-connect-data' : path.resolve(process.cwd(), 'data'));
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'auth.db');

  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS auth_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      totp_secret TEXT NOT NULL,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      recovery_hashes_json TEXT NOT NULL DEFAULT '[]',
      google_uid TEXT UNIQUE,
      google_email TEXT,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER NOT NULL DEFAULT 0,
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  dbInstance = db;
  return db;
}

export function findAuthUserByEmail(email: string): AuthUserRow | null {
  const db = getAuthDb();
  const stmt = db.prepare('SELECT * FROM auth_users WHERE email = ? LIMIT 1');
  const row = stmt.get(email.trim().toLowerCase()) as AuthUserRow | undefined;
  return row ?? null;
}

export function findAuthUserById(id: string): AuthUserRow | null {
  const db = getAuthDb();
  const stmt = db.prepare('SELECT * FROM auth_users WHERE id = ? LIMIT 1');
  const row = stmt.get(id) as AuthUserRow | undefined;
  return row ?? null;
}

export function findAuthUserByGoogleUid(googleUid: string): AuthUserRow | null {
  const db = getAuthDb();
  const stmt = db.prepare('SELECT * FROM auth_users WHERE google_uid = ? LIMIT 1');
  const row = stmt.get(googleUid) as AuthUserRow | undefined;
  return row ?? null;
}

export function insertAuthUser(user: {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  passwordHash: string;
  passwordSalt: string;
  totpSecret: string;
  recoveryHashesJson: string;
}): AuthUserRow {
  const db = getAuthDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO auth_users (
      id, email, first_name, last_name, phone,
      password_hash, password_salt, totp_secret, totp_enabled,
      recovery_hashes_json, failed_attempts, locked_until, token_version,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, 0, 1, ?, ?)
  `);
  stmt.run(
    user.id,
    user.email.trim().toLowerCase(),
    user.firstName,
    user.lastName,
    user.phone,
    user.passwordHash,
    user.passwordSalt,
    user.totpSecret,
    user.recoveryHashesJson,
    now,
    now,
  );
  return findAuthUserById(user.id)!;
}

export function enableUserTotp(userId: string): AuthUserRow {
  const db = getAuthDb();
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE auth_users SET totp_enabled = 1, failed_attempts = 0, locked_until = 0, updated_at = ? WHERE id = ?',
  ).run(now, userId);
  return findAuthUserById(userId)!;
}

export function recordFailedAttempt(userId: string, nextAttempts: number, lockedUntil: number): void {
  const db = getAuthDb();
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE auth_users SET failed_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?',
  ).run(nextAttempts, lockedUntil, now, userId);
}

export function resetFailedAttempts(userId: string): void {
  const db = getAuthDb();
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE auth_users SET failed_attempts = 0, locked_until = 0, updated_at = ? WHERE id = ?',
  ).run(now, userId);
}

export function updateRecoveryHashes(userId: string, hashesJson: string): void {
  const db = getAuthDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE auth_users SET recovery_hashes_json = ?, updated_at = ? WHERE id = ?').run(
    hashesJson,
    now,
    userId,
  );
}

export function bindGoogleAccount(userId: string, googleUid: string, googleEmail: string): AuthUserRow {
  const db = getAuthDb();
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE auth_users SET google_uid = ?, google_email = ?, updated_at = ? WHERE id = ?',
  ).run(googleUid, googleEmail.trim().toLowerCase(), now, userId);
  return findAuthUserById(userId)!;
}

export function bumpTokenVersion(userId: string): void {
  const db = getAuthDb();
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE auth_users SET token_version = token_version + 1, updated_at = ? WHERE id = ?',
  ).run(now, userId);
}
