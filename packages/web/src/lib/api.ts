import { ApiSpec, createApiClient, type ApiResult } from '@contentskills/api-schema';
import { env } from './env';
import { authClient } from './supabase/browser';
import { tokenAnswer, type TokenAnswer } from './unlock';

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

/**
 * Asks the server whose token this is: `session` is the person's, which opens the web app; `oauth` is this install's
 * agent token (from .data/mcp.json) and `api_key` a key made for an agent, which must not. A server that did not
 * answer is told apart from one that said no, so the person is not sent looking for a mistake in a right token.
 */
export async function askWhoseToken(token: string): Promise<TokenAnswer> {
  if (!token) return 'refused';
  let response: Response;
  try {
    response = await fetch(`${env.apiUrl.replace(/\/+$/, '')}/v1/me`, {
      headers: { accept: 'application/json', authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
  } catch {
    return tokenAnswer(null, null);
  }
  return tokenAnswer(response.status, await response.json().catch(() => null));
}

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
