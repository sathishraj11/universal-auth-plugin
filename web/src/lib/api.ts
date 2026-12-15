const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '';

export interface AuthTokens {
  accessToken: string;
  sessionId?: string;
}

export interface UserProfile {
  userId: string;
  email: string;
}

interface ApiErrorBody {
  message?: string;
  code?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let refreshInFlight: { sessionId: string; promise: Promise<AuthTokens> } | undefined;

async function request<T>(
  path: string,
  options: RequestInit = {},
  accessToken?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });
  } catch {
    throw new ApiError('Could not reach the authentication server. Check that it is running and try again.', 0);
  } finally {
    clearTimeout(timeout);
  }

  const body = await response.json().catch(() => undefined) as ApiErrorBody | undefined;
  if (!response.ok) {
    throw new ApiError(
      body?.message ?? `The request failed (${response.status}).`,
      response.status,
      body?.code
    );
  }
  return body as T;
}

export function register(email: string, password: string): Promise<{ userId: string }> {
  return request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function login(email: string, password: string): Promise<AuthTokens> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function refreshSession(sessionId: string): Promise<AuthTokens> {
  if (refreshInFlight?.sessionId === sessionId) return refreshInFlight.promise;
  const promise = request<AuthTokens>('/api/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ sessionId }),
  }).finally(() => {
    if (refreshInFlight?.promise === promise) refreshInFlight = undefined;
  });
  refreshInFlight = { sessionId, promise };
  return promise;
}

export function getProfile(accessToken: string): Promise<{ user: UserProfile }> {
  return request('/api/protected/profile', {}, accessToken);
}

export function logout(sessionId: string): Promise<{ success: boolean }> {
  return request('/api/auth/logout', {
    method: 'POST',
    body: JSON.stringify({ sessionId }),
  });
}

export function logoutAll(accessToken: string): Promise<{ success: boolean }> {
  return request('/api/auth/logout-all', { method: 'POST' }, accessToken);
}

export function requestPasswordReset(email: string): Promise<{ message: string }> {
  return request('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
  return request('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
}

export function verifyEmail(token: string): Promise<{ message: string }> {
  return request('/api/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}
