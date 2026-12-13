import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api, setToken } from "../lib/api";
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
    } catch {
      setUser(null);
      setPreferences(null);
    }
  }, [apply]);

  useEffect(() => {
    let active = true;
    api
      .get<AuthPayload>("/auth/me", false)
      .then((payload) => {
        if (active) apply(payload);
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setPreferences(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apply]);

  useEffect(() => {
    const handler = () => {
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
