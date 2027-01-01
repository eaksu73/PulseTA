// HTTP middleware for PulseTA authentication & per-user workspace persistence.
import { AuthError, createAuthStore } from './authStore.mjs';

const COOKIE_NAME = 'pulseta_session';
const COOKIE_MAX_AGE_SEC = 30 * 86400;
const MAX_BODY_BYTES = 512 * 1024;
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_ATTEMPTS = 25;

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  const parts = String(cookieHeader).split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function buildSessionCookie(token, maxAgeSec = COOKIE_MAX_AGE_SEC) {
  const secure = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

function buildClearSessionCookie() {
  const secure = process.env.COOKIE_SECURE === 'true' ? '; Secure' : '';
  return `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        aborted = true;
        reject(new AuthError(413, 'Request body exceeds 512 KB limit.'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      if (!chunks.length) return resolve({});
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const parsed = JSON.parse(text);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(new AuthError(400, 'Expected a JSON object body.'));
        }
        resolve(parsed);
      } catch {
        reject(new AuthError(400, 'Invalid JSON body.'));
      }
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function createAuthMiddleware(options = {}) {
  const store = options.store || createAuthStore({ dataDir: options.dataDir });
  const ownsStore = !options.store;
  const attempts = new Map();

  function getClientIp(req) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0].trim();
    }
    return req.socket?.remoteAddress || 'unknown';
  }

  function checkRateLimit(req) {
    const ip = getClientIp(req);
    const now = Date.now();
    const entry = attempts.get(ip);
    if (!entry || now > entry.resetAt) {
      attempts.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
      if (attempts.size > 500) {
        for (const [k, v] of attempts) {
          if (now > v.resetAt) attempts.delete(k);
        }
      }
      return true;
    }
    entry.count += 1;
    return entry.count <= RATE_MAX_ATTEMPTS;
  }

  const middleware = async (req, res, next) => {
    const rawUrl = req.url || '/';
    const urlPath = rawUrl.split('?')[0];
    if (!urlPath.startsWith('/api/auth/') && urlPath !== '/api/workspace') {
      return next ? next() : undefined;
    }

    const method = (req.method || 'GET').toUpperCase();
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[COOKIE_NAME] || null;

    try {
      // GET /api/auth/me
      if (urlPath === '/api/auth/me' && method === 'GET') {
        const user = token ? store.getSessionUser(token) : null;
        return sendJson(res, 200, { authAvailable: true, user });
      }

      // POST /api/auth/register
      if (urlPath === '/api/auth/register' && method === 'POST') {
        if (!checkRateLimit(req)) {
          return sendJson(res, 429, { error: 'Too many attempts. Please wait a few minutes and try again.' });
        }
        const body = await readJsonBody(req);
        const { user, workspace, workspaceUpdatedAt } = store.registerUser({
          username: body.username,
          displayName: body.displayName,
          password: body.password,
          initialWorkspace: isPlainObject(body.initialWorkspace) ? body.initialWorkspace : undefined,
        });
        const session = store.createSession(user.id);
        return sendJson(
          res,
          201,
          { user, workspace, updatedAt: workspaceUpdatedAt },
          { 'Set-Cookie': buildSessionCookie(session.token) },
        );
      }

      // POST /api/auth/login
      if (urlPath === '/api/auth/login' && method === 'POST') {
        if (!checkRateLimit(req)) {
          return sendJson(res, 429, { error: 'Too many attempts. Please wait a few minutes and try again.' });
        }
        const body = await readJsonBody(req);
        const user = store.authenticateUser({
          username: body.username,
          password: body.password,
        });
        const session = store.createSession(user.id);
        const { data: workspace, updatedAt } = store.getWorkspace(user.id);
        return sendJson(
          res,
          200,
          { user, workspace, updatedAt },
          { 'Set-Cookie': buildSessionCookie(session.token) },
        );
      }

      // POST /api/auth/logout
      if (urlPath === '/api/auth/logout' && method === 'POST') {
        if (token) store.deleteSession(token);
        return sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': buildClearSessionCookie() },
        );
      }

      // POST /api/auth/password
      if (urlPath === '/api/auth/password' && method === 'POST') {
        const user = token ? store.getSessionUser(token) : null;
        if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        store.changePassword(user.id, body.currentPassword, body.newPassword, token);
        return sendJson(res, 200, { ok: true });
      }

      // GET /api/workspace
      if (urlPath === '/api/workspace' && method === 'GET') {
        const user = token ? store.getSessionUser(token) : null;
        if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
        const { data, updatedAt } = store.getWorkspace(user.id);
        return sendJson(res, 200, { workspace: data, updatedAt });
      }

      // PUT /api/workspace
      if (urlPath === '/api/workspace' && method === 'PUT') {
        const user = token ? store.getSessionUser(token) : null;
        if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
        const body = await readJsonBody(req);
        const workspaceData = body.data;
        if (!isPlainObject(workspaceData)) {
          return sendJson(res, 400, { error: 'Field "data" must be a JSON object.' });
        }
        const { updatedAt } = store.saveWorkspace(user.id, workspaceData);
        return sendJson(res, 200, { ok: true, updatedAt });
      }

      return sendJson(res, 405, { error: `Method ${method} not allowed for ${urlPath}` });
    } catch (err) {
      if (err instanceof AuthError) {
        return sendJson(res, err.status, { error: err.message });
      }
      return sendJson(res, 500, { error: err?.message || 'Internal authentication error' });
    }
  };

  middleware.store = store;
  middleware.close = () => {
    if (ownsStore) store.close();
  };
  return middleware;
}
