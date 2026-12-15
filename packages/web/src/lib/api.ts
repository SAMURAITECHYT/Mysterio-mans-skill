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

/** Validates the remote install token without persisting it in a cookie or URL. */
export async function validateRemoteAccessToken(token: string): Promise<boolean> {
  if (!token) return false;
  try {
    const response = await fetch(`${env.apiUrl.replace(/\/+$/, '')}/v1/me`, {
      headers: { accept: 'application/json', authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    return response.ok;
  } catch {
    return false;
  }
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
