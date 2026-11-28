const TOKEN_KEY = 'kl.token';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors?: Record<string, string>,
    /** The whole problem response, for endpoints that send more than a message (e.g. the model's reply). */
    readonly body?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function toError(response: Response): Promise<ApiError> {
  let detail = response.statusText;
  let fieldErrors: Record<string, string> | undefined;
  let body: Record<string, unknown> | undefined;
  try {
    body = await response.json();
    detail = (body?.detail as string | undefined) ?? (body?.message as string | undefined) ?? detail;
    fieldErrors = body?.fieldErrors as Record<string, string> | undefined;
  } catch {
    // A non-JSON error body is not worth surfacing; the status already tells the story.
  }
  return new ApiError(response.status, detail, fieldErrors, body);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');

  const response = await fetch(path, { ...init, headers, credentials: 'same-origin' });

  // A 401 from the login call is a bad-credentials answer, not an expired session; surface the
  // server's real message. Any other 401 means the token lapsed, so clear it and bounce to /login.
  if (response.status === 401 && !path.endsWith('/auth/login')) {
    setToken(null);
    window.location.assign('/login');
    throw new ApiError(401, 'Your session has expired');
  }
  if (!response.ok) throw await toError(response);
  if (response.status === 204) return undefined as T;

  return (await response.json()) as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  /** `signal` lets the caller abort a long request (e.g. LLM extraction). */
  post: <T>(path: string, body?: unknown, options: { signal?: AbortSignal } = {}) =>
    request<T>(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: options.signal,
    }),
  /** `keepalive` lets the request finish after the page is closed (unlike sendBeacon, it keeps the auth header). */
  put: <T>(path: string, body?: unknown, options: { keepalive?: boolean } = {}) =>
    request<T>(path, {
      method: 'PUT',
      body: body === undefined ? undefined : JSON.stringify(body),
      keepalive: options.keepalive,
    }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<T>(path, { method: 'POST', body: form });
  },
};

/** Downloads a file through the authenticated API and hands it to the browser as a download. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(path, { headers, credentials: 'same-origin' });
  if (!response.ok) throw await toError(response);

  const disposition = response.headers.get('Content-Disposition') ?? '';
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Uploaded images win over the source URL, matching what the editor implies. */
export function imageSrc(imageKey?: string | null, imageUrl?: string | null): string | null {
  if (imageKey) return `/api/images/${imageKey}`;
  return imageUrl ?? null;
}
