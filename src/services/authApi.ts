import type { AuthUser, WorkspaceSnapshot } from '../types/workspace';
import { IS_SINGLE_FILE } from './marketApi';

export interface AuthMeResponse {
  authAvailable: boolean;
  user: AuthUser | null;
}

export interface AuthSessionResponse {
  user: AuthUser;
  workspace: WorkspaceSnapshot | null;
  updatedAt: number | null;
}

export interface WorkspaceResponse {
  workspace: WorkspaceSnapshot | null;
  updatedAt: number | null;
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) return null;
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchAuthMe(): Promise<AuthMeResponse> {
  if (IS_SINGLE_FILE) {
    return { authAvailable: false, user: null };
  }
  try {
    const res = await fetch('/api/auth/me', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) return { authAvailable: false, user: null };
    const data = await parseJsonSafe<{ authAvailable?: boolean; user?: AuthUser | null }>(res);
    if (!data || data.authAvailable !== true) {
      return { authAvailable: false, user: null };
    }
    return { authAvailable: true, user: data.user ?? null };
  } catch {
    return { authAvailable: false, user: null };
  }
}

export async function registerAccount(params: {
  username: string;
  displayName?: string;
  password: string;
  initialWorkspace?: WorkspaceSnapshot;
}): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<AuthSessionResponse & { error?: string }>(res);
  if (!res.ok || !data?.user) {
    throw new Error(data?.error || `Registration failed (${res.status})`);
  }
  return {
    user: data.user,
    workspace: data.workspace ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

export async function loginAccount(params: {
  username: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonSafe<AuthSessionResponse & { error?: string }>(res);
  if (!res.ok || !data?.user) {
    throw new Error(data?.error || `Sign in failed (${res.status})`);
  }
  return {
    user: data.user,
    workspace: data.workspace ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

export async function logoutAccount(): Promise<void> {
  if (IS_SINGLE_FILE) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
  } catch {
    // ignore network errors on logout
  }
}

export async function changeAccountPassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const res = await fetch('/api/auth/password', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data?.error || `Password update failed (${res.status})`);
  }
}

export async function fetchWorkspace(): Promise<WorkspaceResponse> {
  const res = await fetch('/api/workspace', {
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const data = await parseJsonSafe<WorkspaceResponse & { error?: string }>(res);
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load workspace (${res.status})`);
  }
  return {
    workspace: data?.workspace ?? null,
    updatedAt: data?.updatedAt ?? null,
  };
}

export async function saveWorkspace(snapshot: WorkspaceSnapshot): Promise<number> {
  const res = await fetch('/api/workspace', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data: snapshot }),
  });
  const data = await parseJsonSafe<{ ok?: boolean; updatedAt?: number; error?: string }>(res);
  if (!res.ok) {
    throw new Error(data?.error || `Failed to save workspace (${res.status})`);
  }
  return Number(data?.updatedAt ?? Date.now());
}
