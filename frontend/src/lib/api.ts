const CSRF_COOKIE = "lifeos_csrf";
const CACHE_PREFIX = "lifeos:cache:";
const TOKEN_KEY = "lifeos:token";

export const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");
export const REMOTE_API = API_BASE.length > 0;

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

export class ApiError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

export class OfflineError extends Error {
  constructor(message = "You appear to be offline") {
    super(message);
  }
}

export function isOfflineError(error: unknown): error is OfflineError {
  return error instanceof OfflineError;
}

function readCookie(name: string): string {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : "";
}

function extractMessage(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "msg" in item) {
          const loc = Array.isArray((item as { loc?: unknown[] }).loc)
            ? (item as { loc?: unknown[] }).loc!.slice(1).join(".")
            : "";
          return loc ? `${loc}: ${(item as { msg: string }).msg}` : (item as { msg: string }).msg;
        }
        return "";
      })
      .filter(Boolean);
    if (parts.length) return parts.join("; ");
  }
  return fallback;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

export async function rawRequest(path: string, options: RequestOptions = {}): Promise<Response> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!REMOTE_API && method !== "GET" && method !== "HEAD") {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers,
      credentials: REMOTE_API ? "omit" : "include",
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch {
    throw new OfflineError();
  }
  return response;
}

function cacheGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function cacheSet(key: string, data: unknown) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data));
  } catch {
    /* storage full or unavailable */
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (!getToken()) return false;
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await rawRequest("/auth/refresh", { method: "POST", body: {} });
        if (!response.ok) return false;
        const data = (await response.json()) as { access_token?: string };
        if (data?.access_token) {
          setToken(data.access_token);
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
  useCache = true,
  retried = false,
): Promise<T> {
  const method = options.method ?? "GET";
  let response: Response;
  try {
    response = await rawRequest(path, options);
  } catch (error) {
    if (error instanceof OfflineError && method === "GET" && useCache) {
      const cached = cacheGet<T>(path);
      if (cached !== null) {
        window.dispatchEvent(new CustomEvent("lifeos:stale", { detail: { path } }));
        return cached;
      }
    }
    throw error;
  }

  if (response.status === 401) {
    const refreshable =
      !retried &&
      !path.startsWith("/auth/login") &&
      !path.startsWith("/auth/register") &&
      !path.startsWith("/auth/refresh");
    if (refreshable && (await tryRefreshSession())) {
      return request<T>(path, options, useCache, true);
    }
    if (!path.startsWith("/auth/login") && !path.startsWith("/auth/register")) {
      setToken(null);
      window.dispatchEvent(new Event("lifeos:unauthorized"));
    }
    throw new ApiError(401, "Session expired. Please sign in again.");
  }

  if (!response.ok) {
    let detail: unknown = undefined;
    try {
      const payload = await response.json();
      detail = payload?.detail;
    } catch {
      detail = undefined;
    }
    throw new ApiError(
      response.status,
      extractMessage(detail, `Request failed (${response.status})`),
      detail,
    );
  }

  if (response.status === 204) return undefined as T;
  const data = (await response.json()) as T;
  if (method === "GET" && useCache) {
    cacheSet(path, data);
  }
  return data;
}

export const api = {
  get: <T>(path: string, useCache = true) => request<T>(path, { method: "GET" }, useCache),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  delete: <T>(path: string, body?: unknown) => request<T>(path, { method: "DELETE", body }),
};

export function buildQuery(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  });
  const query = search.toString();
  return query ? `?${query}` : "";
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
