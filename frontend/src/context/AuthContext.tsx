import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, isOfflineError, setToken } from "../lib/api";
import type { AuthPayload, Preferences, User } from "../lib/types";
import { useTheme } from "./ThemeContext";

interface RegisterInput {
  email: string;
  full_name: string;
  password: string;
  timezone?: string;
}

interface AuthContextValue {
  user: User | null;
  preferences: Preferences | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  updateUser: (patch: { full_name?: string; timezone?: string }) => Promise<void>;
  updatePreferences: (patch: Partial<Preferences>) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const USER_CACHE_KEY = "lifeos:user-cache";

interface CachedSession {
  user: User;
  preferences: Preferences;
}

function readSessionCache(): CachedSession | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as CachedSession) : null;
  } catch {
    return null;
  }
}

function writeSessionCache(payload: AuthPayload) {
  try {
    localStorage.setItem(
      USER_CACHE_KEY,
      JSON.stringify({ user: payload.user, preferences: payload.preferences }),
    );
  } catch {
    /* storage unavailable */
  }
}

function clearSessionCache() {
  try {
    localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [loading, setLoading] = useState(true);

  const apply = useCallback(
    (payload: AuthPayload) => {
      if (payload.access_token) setToken(payload.access_token);
      writeSessionCache(payload);
      setUser(payload.user);
      setPreferences(payload.preferences);
      if (payload.preferences?.theme) setTheme(payload.preferences.theme);
    },
    [setTheme],
  );

  const refresh = useCallback(async () => {
    try {
      const payload = await api.get<AuthPayload>("/auth/me", false);
      apply(payload);
    } catch (err) {
      // Only a real 401 ends the session. Offline/backend-sleep errors keep it.
      if (err instanceof ApiError && err.status === 401) {
        clearSessionCache();
        setUser(null);
        setPreferences(null);
      }
    }
  }, [apply]);

  useEffect(() => {
    let active = true;
    api
      .get<AuthPayload>("/auth/me", false)
      .then((payload) => {
        if (active) apply(payload);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const isAuthError = err instanceof ApiError && err.status === 401;
        if (isAuthError) {
          clearSessionCache();
          setUser(null);
          setPreferences(null);
          return;
        }
        // Offline or backend asleep: restore the cached session instead of logging out.
        const cached = readSessionCache();
        if (cached && (isOfflineError(err) || !navigator.onLine)) {
          setUser(cached.user);
          setPreferences(cached.preferences);
          if (cached.preferences?.theme) setTheme(cached.preferences.theme);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apply, setTheme]);

  // Sliding session: quietly refresh the token every 6h and whenever the app becomes visible.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const silentRefresh = async () => {
      if (!navigator.onLine || document.visibilityState === "hidden") return;
      try {
        const payload = await api.post<AuthPayload>("/auth/refresh", {});
        if (!cancelled && payload.access_token) apply(payload);
      } catch {
        /* non-fatal: api layer handles true 401s */
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void silentRefresh();
    };
    const timer = window.setInterval(() => void silentRefresh(), 6 * 60 * 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user, apply]);

  useEffect(() => {
    const handler = () => {
      clearSessionCache();
      setToken(null);
      setUser(null);
      setPreferences(null);
    };
    window.addEventListener("lifeos:unauthorized", handler);
    return () => window.removeEventListener("lifeos:unauthorized", handler);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const payload = await api.post<AuthPayload>("/auth/login", { email, password });
      apply(payload);
    },
    [apply],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const payload = await api.post<AuthPayload>("/auth/register", {
        ...input,
        timezone: input.timezone || browserTimezone(),
      });
      apply(payload);
    },
    [apply],
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      /* still clear local state */
    }
    setToken(null);
    clearSessionCache();
    setUser(null);
    setPreferences(null);
  }, []);

  const updateUser = useCallback(
    async (patch: { full_name?: string; timezone?: string }) => {
      const payload = await api.patch<AuthPayload>("/auth/me", patch);
      apply(payload);
    },
    [apply],
  );

  const updatePreferences = useCallback(
    async (patch: Partial<Preferences>) => {
      const next = await api.patch<Preferences>("/settings/preferences", patch);
      setPreferences(next);
      if (next.theme) setTheme(next.theme);
    },
    [setTheme],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      preferences,
      loading,
      login,
      register,
      logout,
      refresh,
      updateUser,
      updatePreferences,
    }),
    [user, preferences, loading, login, register, logout, refresh, updateUser, updatePreferences],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
