// SQLite-backed user auth & per-user workspace store using Node 24 built-ins (zero npm deps).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SESSION_TTL_MS = 30 * 86400 * 1000;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,24}$/;

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, expectedHash, salt) {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sanitizeUserRow(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    createdAt: Number(row.created_at),
  };
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function createAuthStore({ dataDir } = {}) {
  const dir = dataDir || process.env.PULSETA_DATA_DIR || path.resolve(__dirname, '../data');
  fs.mkdirSync(dir, { recursive: true });
  const dbPath = path.join(dir, 'pulseta.db');
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS workspaces (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  const stmtInsertUser = db.prepare(`
    INSERT INTO users (username, display_name, password_hash, password_salt, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const stmtFindUserByUsername = db.prepare(`
    SELECT id, username, display_name, password_hash, password_salt, created_at, updated_at
    FROM users WHERE username = ? COLLATE NOCASE
  `);
  const stmtFindUserById = db.prepare(`
    SELECT id, username, display_name, password_hash, password_salt, created_at, updated_at
    FROM users WHERE id = ?
  `);
  const stmtUpdatePassword = db.prepare(`
    UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?
  `);
  const stmtInsertSession = db.prepare(`
    INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)
  `);
  const stmtGetSessionUser = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.created_at, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `);
  const stmtDeleteSession = db.prepare(`DELETE FROM sessions WHERE token = ?`);
  const stmtDeleteExpiredSessions = db.prepare(`DELETE FROM sessions WHERE expires_at <= ?`);
  const stmtDeleteOtherSessions = db.prepare(`DELETE FROM sessions WHERE user_id = ? AND token != ?`);
  const stmtGetWorkspace = db.prepare(`SELECT data, updated_at FROM workspaces WHERE user_id = ?`);
  const stmtUpsertWorkspace = db.prepare(`
    INSERT INTO workspaces (user_id, data, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
  `);

  let lastCleanupAt = 0;
  function maybeCleanupExpired() {
    const now = Date.now();
    if (now - lastCleanupAt < 10 * 60_000) return;
    lastCleanupAt = now;
    try {
      stmtDeleteExpiredSessions.run(now);
    } catch {
      // non-fatal
    }
  }

  function registerUser({ username, displayName, password, initialWorkspace }) {
    const cleanUser = String(username || '').trim();
    if (!USERNAME_RE.test(cleanUser)) {
      throw new AuthError(400, 'Username must be 3–24 characters (letters, numbers, ".", "_", "-").');
    }
    const rawPass = String(password ?? '');
    if (rawPass.length < 6 || rawPass.length > 128) {
      throw new AuthError(400, 'Password must be between 6 and 128 characters.');
    }
    const cleanDisplay = String(displayName || '').trim().slice(0, 40) || cleanUser;

    const existing = stmtFindUserByUsername.get(cleanUser);
    if (existing) {
      throw new AuthError(409, 'That username is already taken.');
    }

    const now = Date.now();
    const { hash, salt } = hashPassword(rawPass);
    let userId;
    try {
      const info = stmtInsertUser.run(cleanUser, cleanDisplay, hash, salt, now, now);
      userId = Number(info.lastInsertRowid);
    } catch (err) {
      if (String(err?.message || '').includes('UNIQUE')) {
        throw new AuthError(409, 'That username is already taken.');
      }
      throw err;
    }

    let workspace = null;
    if (isPlainObject(initialWorkspace)) {
      stmtUpsertWorkspace.run(userId, JSON.stringify(initialWorkspace), now);
      workspace = initialWorkspace;
    }

    return {
      user: {
        id: userId,
        username: cleanUser,
        displayName: cleanDisplay,
        createdAt: now,
      },
      workspace,
      workspaceUpdatedAt: workspace ? now : null,
    };
  }

  function authenticateUser({ username, password }) {
    const cleanUser = String(username || '').trim();
    const rawPass = String(password ?? '');
    if (!cleanUser || !rawPass) {
      throw new AuthError(400, 'Username and password are required.');
    }
    const row = stmtFindUserByUsername.get(cleanUser);
    if (!row || !verifyPassword(rawPass, String(row.password_hash), String(row.password_salt))) {
      throw new AuthError(401, 'Invalid username or password.');
    }
    return sanitizeUserRow(row);
  }

  function createSession(userId) {
    maybeCleanupExpired();
    const token = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;
    stmtInsertSession.run(token, userId, now, expiresAt);
    return { token, expiresAt };
  }

  function getSessionUser(token) {
    if (!token || typeof token !== 'string' || token.length < 16) return null;
    maybeCleanupExpired();
    const row = stmtGetSessionUser.get(token);
    if (!row) return null;
    if (Number(row.expires_at) <= Date.now()) {
      stmtDeleteSession.run(token);
      return null;
    }
    return sanitizeUserRow(row);
  }

  function deleteSession(token) {
    if (!token) return;
    stmtDeleteSession.run(token);
  }

  function changePassword(userId, currentPassword, newPassword, keepToken = null) {
    const rawCur = String(currentPassword ?? '');
    const rawNew = String(newPassword ?? '');
    if (!rawCur) throw new AuthError(400, 'Current password is required.');
    if (rawNew.length < 6 || rawNew.length > 128) {
      throw new AuthError(400, 'New password must be between 6 and 128 characters.');
    }
    const row = stmtFindUserById.get(userId);
    if (!row) throw new AuthError(404, 'Account not found.');
    if (!verifyPassword(rawCur, String(row.password_hash), String(row.password_salt))) {
      throw new AuthError(401, 'Current password is incorrect.');
    }
    const { hash, salt } = hashPassword(rawNew);
    stmtUpdatePassword.run(hash, salt, Date.now(), userId);
    if (keepToken) {
      stmtDeleteOtherSessions.run(userId, keepToken);
    }
    return true;
  }

  function getWorkspace(userId) {
    const row = stmtGetWorkspace.get(userId);
    if (!row) return { data: null, updatedAt: null };
    try {
      const parsed = JSON.parse(String(row.data));
      return {
        data: isPlainObject(parsed) ? parsed : null,
        updatedAt: Number(row.updated_at),
      };
    } catch {
      return { data: null, updatedAt: null };
    }
  }

  function saveWorkspace(userId, dataObj) {
    if (!isPlainObject(dataObj)) {
      throw new AuthError(400, 'Workspace data must be a JSON object.');
    }
    const serialized = JSON.stringify(dataObj);
    if (Buffer.byteLength(serialized, 'utf8') > 512 * 1024) {
      throw new AuthError(413, 'Workspace payload is too large.');
    }
    const now = Date.now();
    stmtUpsertWorkspace.run(userId, serialized, now);
    return { updatedAt: now };
  }

  function close() {
    try {
      db.close();
    } catch {
      // ignore double close
    }
  }

  return {
    dbPath,
    registerUser,
    authenticateUser,
    createSession,
    getSessionUser,
    deleteSession,
    changePassword,
    getWorkspace,
    saveWorkspace,
    close,
  };
}
