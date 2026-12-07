import { auth } from '../../config/firebase';

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) || '/api';

const inFlightGets = new Map<string, Promise<unknown>>();

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function resolveBearerToken(forceRefresh = false): Promise<string> {
  if (!auth.currentUser) {
    await auth.authStateReady();
  }
  if (!auth.currentUser) {
    throw new ApiClientError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return auth.currentUser.getIdToken(forceRefresh);
}

async function rawRequest<T>(
  endpoint: string,
  options: RequestInit & { skipDedupe?: boolean } = {},
  retried = false,
): Promise<T> {
  const token = await resolveBearerToken(retried);
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${path}`;
  const isBodyFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(isBodyFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
    Authorization: `Bearer ${token}`,
  };

  const response = await fetch(url, { ...options, headers });

  if (response.status === 401 && !retried) {
    return rawRequest<T>(endpoint, options, true);
  }

  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    const code = json?.error?.code || 'REQUEST_FAILED';
    const msg = json?.error?.message || json?.message || `Request failed (${response.status})`;
    throw new ApiClientError(response.status, code, msg);
  }

  return (json && json.data !== undefined ? json.data : json) as T;
}

export const httpClient = {
  get<T>(endpoint: string, options: { signal?: AbortSignal; skipDedupe?: boolean } = {}): Promise<T> {
    const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    if (!options.skipDedupe && !options.signal) {
      const existing = inFlightGets.get(path);
      if (existing) return existing as Promise<T>;
      const promise = rawRequest<T>(path, { method: 'GET' }).finally(() => {
        inFlightGets.delete(path);
      });
      inFlightGets.set(path, promise);
      return promise;
    }
    return rawRequest<T>(path, { method: 'GET', signal: options.signal });
  },

  post<T>(endpoint: string, body?: unknown, options: { signal?: AbortSignal } = {}): Promise<T> {
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    return rawRequest<T>(endpoint, {
      method: 'POST',
      body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
      signal: options.signal,
    });
  },

  patch<T>(endpoint: string, body?: unknown): Promise<T> {
    return rawRequest<T>(endpoint, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },

  put<T>(endpoint: string, body?: unknown): Promise<T> {
    return rawRequest<T>(endpoint, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },

  delete<T>(endpoint: string): Promise<T> {
    return rawRequest<T>(endpoint, { method: 'DELETE' });
  },

  async streamPost(
    endpoint: string,
    body: unknown,
    handlers: {
      onDelta: (text: string) => void;
      onDone?: (meta?: Record<string, unknown>) => void;
      signal?: AbortSignal;
    },
  ): Promise<void> {
    const token = await resolveBearerToken(false);
    const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal: handlers.signal,
    });

    if (!res.ok || !res.body) {
      const errJson = await res.json().catch(() => null);
      throw new ApiClientError(
        res.status,
        errJson?.error?.code || 'STREAM_FAILED',
        errJson?.error?.message || `Streaming request failed (${res.status})`,
      );
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        try {
          const event = JSON.parse(line.slice(5).trim());
          if (event?.type === 'delta' && typeof event.text === 'string') {
            handlers.onDelta(event.text);
          } else if (event?.type === 'done') {
            handlers.onDone?.(event);
          }
        } catch {
          // Ignore partial SSE chunk
        }
      }
    }
  },
};
