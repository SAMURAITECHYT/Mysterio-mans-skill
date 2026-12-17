import { ApiSpec, createApiClient, type ApiResult } from '@contentskills/api-schema';
import { env } from './env';
import { authClient } from './supabase/browser';

const ACCESS_TOKEN_KEY = 'contentskills_access_token';

export function readRemoteAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Removes the tab's remote access token; Sign out in remote mode clears it and returns to /access. */
export function clearRemoteAccessToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  } catch {
    // Storage can be unavailable; the caller still navigates away.
  }
}

export type RemoteTokenKind = 'session' | 'oauth' | 'api_key';

/**
 * How the server accepted a token: `session` is the person signed in to the web app; in protected
 * remote mode `oauth` is this install's agent token (from .data/mcp.json), which must not unlock /access.
 */
export async function remoteTokenKind(token: string): Promise<RemoteTokenKind | null> {
  if (!token) return null;
  try {
    const response = await fetch(`${env.apiUrl.replace(/\/+$/, '')}/v1/me`, {
      headers: { accept: 'application/json', authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const body = (await response.json().catch(() => null)) as { via?: unknown } | null;
    return body?.via === 'session' || body?.via === 'oauth' || body?.via === 'api_key' ? body.via : null;
  } catch {
    return null;
  }
}

/**
 * Only the person's own server session unlocks /access. A network failure, an unexpected answer or
 * an agent credential all fail closed: an unknown kind must never be treated as an unlock.
 */
export const unlocksAccess = (kind: RemoteTokenKind | null): boolean => kind === 'session';

/** The typed API client, sending the signed-in user's access token. */
export const api = createApiClient(ApiSpec, {
  baseUrl: env.apiUrl,
  getToken: async () => {
    if (env.localMode) return env.localToken || null;
    if (env.remoteAccess) return readRemoteAccessToken();
    return (await authClient().auth.getSession()).data.session?.access_token ?? null;
  },
});

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** For react-query: returns the data, or throws so the query enters its error state. */
export async function unwrap<T>(result: Promise<ApiResult<T>>): Promise<T> {
  const settled = await result;
  if (settled.ok) return settled.data;
  throw new ApiError(settled.status, settled.error.code, settled.error.message);
}
