import { useCallback, useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme, type ThemeMode } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { api } from "../lib/api";
import { flushQueue, queueLength } from "../lib/offline";
import type { Reminder } from "../lib/types";
import { useInstallPrompt } from "../lib/useInstallPrompt";
import { cn, initials, todayISO } from "../lib/utils";
import { Icon, Logo } from "./Icon";
import { InstallBanner } from "./InstallBanner";
import { SheetHeader } from "./ui";

const mainNav = [
  { to: "/", label: "Home", icon: "home" },
  { to: "/tasks", label: "Tasks", icon: "tasks" },
  { to: "/exams", label: "Exams", icon: "exam" },
  { to: "/career", label: "Career", icon: "career" },
  { to: "/habits", label: "Habits", icon: "habits" },
  { to: "/calendar", label: "Calendar", icon: "calendar" },
  { to: "/goals", label: "Goals", icon: "goals" },
  { to: "/notes", label: "Notes", icon: "notes" },
  { to: "/timeline", label: "Timeline", icon: "clock" },
  { to: "/analytics", label: "Analytics", icon: "analytics" },
  { to: "/review", label: "Review", icon: "book" },
  { to: "/ai", label: "AI Coach", icon: "ai" },
  { to: "/settings", label: "Settings", icon: "settings" },
];

const bottomNav = [
  { to: "/", label: "Home", icon: "home" },
  { to: "/tasks", label: "Tasks", icon: "tasks" },
  { to: "/exams", label: "Exams", icon: "exam" },
  { to: "/habits", label: "Habits", icon: "habits" },
];

const moreNav = mainNav.filter(
  (item) => !["/", "/tasks", "/exams", "/habits"].includes(item.to),
);

const titles: Record<string, string> = {
  "/": "Home",
  "/tasks": "Tasks",
  "/exams": "Exams",
  "/career": "Career",
  "/habits": "Habits",
  "/calendar": "Calendar",
  "/goals": "Goals",
  "/notes": "Notes",
  "/timeline": "Timeline",
  "/analytics": "Analytics",
  "/review": "Review",
  "/ai": "AI Coach",
  "/settings": "Settings",
};

function ReminderWatcher() {
  const { preferences } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!preferences?.notifications_enabled) return;
    let cancelled = false;

    const seenKey = "lifeos:reminders-seen";
    const readSeen = (): Record<string, string> => {
      try {
        return JSON.parse(localStorage.getItem(seenKey) || "{}") as Record<string, string>;
      } catch {
        return {};
      }
    };

    const check = async () => {
      if (!navigator.onLine) return;
      try {
        const data = await api.get<{ items: Reminder[] }>("/calendar/reminders/due", false);
        if (cancelled) return;
        const seen = readSeen();
        const today = todayISO();
        for (const key of Object.keys(seen)) {
          if (seen[key] !== today) delete seen[key];
        }
        const now = Date.now();
        for (const item of data.items) {
          const when = new Date(item.remind_at).getTime();
          if (Number.isNaN(when) || when < now - 2 * 60 * 60 * 1000) continue;
          const key = item.key || `${item.source || "reminder"}-${item.id}`;
          if (seen[key]) continue;
          seen[key] = today;
          toast.info(item.title);
          if (
            preferences.browser_notifications_enabled &&
            "Notification" in window &&
            Notification.permission === "granted"
          ) {
            try {
              const notification = new Notification("LifeOS reminder", { body: item.title, tag: key });
              notification.onclick = () => {
                window.focus();
                if (item.source === "task") navigate("/tasks");
                else if (item.source === "habit") navigate("/habits");
                else if (item.source === "exam" && item.related_id) navigate(`/exams/${item.related_id}`);
                else if (item.source === "interview") navigate("/career");
                else navigate("/calendar");
                notification.close();
              };
            } catch {
              /* notifications can fail silently */
            }
          }
        }
        try {
          localStorage.setItem(seenKey, JSON.stringify(seen));
        } catch {
          /* ignore */
        }
      } catch {
        /* offline or transient - retry next tick */
      }
    };

    void check();
    const timer = window.setInterval(check, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [preferences, toast, navigate]);

  return null;
}

export function Layout() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { push } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [stale, setStale] = useState(false);
  const [queued, setQueued] = useState(queueLength);
  const { available: installAvailable, install: runInstall, isStandalone, isIOS } = useInstallPrompt();

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onStale = () => {
      setStale(true);
      window.setTimeout(() => setStale(false), 5000);
    };
    const onQueue = () => setQueued(queueLength());
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<{ synced: number; conflicts: number }>).detail;
      if (detail?.synced) push("success", `Synced ${detail.synced} offline change(s)`);
      if (detail?.conflicts) push("error", `${detail.conflicts} offline change(s) conflicted`);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("lifeos:stale", onStale);
    window.addEventListener("lifeos:queue", onQueue);
    window.addEventListener("lifeos:sync-done", onSync);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("lifeos:stale", onStale);
      window.removeEventListener("lifeos:queue", onQueue);
      window.removeEventListener("lifeos:sync-done", onSync);
    };
  }, [push]);

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname]);

  const currentTitle = useMemo(() => {
    if (location.pathname.startsWith("/exams/")) return "Exam details";
    return titles[location.pathname] || "LifeOS";
  }, [location.pathname]);

  const navClass = useCallback(
    ({ isActive }: { isActive: boolean }) =>
      cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
        isActive
          ? "bg-[var(--primary-soft)] text-[var(--primary)]"
          : "text-[var(--muted)] hover:bg-[var(--card-soft)] hover:text-[var(--text)]",
      ),
    [],
  );

  const doLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const installApp = async () => {
    const outcome = await runInstall();
    if (outcome === "accepted") push("success", "LifeOS installed");
    else if (outcome === "dismissed") push("info", "Installation dismissed");
    else if (isIOS) push("info", "Tap the Share icon, then “Add to Home Screen”.");
    else push("info", "Open your browser menu, then choose “Install app”.");
  };

  const themeOptions: { value: ThemeMode; label: string; icon: string }[] = [
    { value: "light", label: "Light", icon: "sun" },
    { value: "dark", label: "Dark", icon: "moon" },
    { value: "system", label: "Auto", icon: "settings" },
  ];

  return (
    <div className="min-h-screen">
      <ReminderWatcher />

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col border-r border-[var(--border)] bg-[var(--surface)]/85 backdrop-blur lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <Logo size={38} />
          <div>
            <p className="text-base font-bold leading-tight">LifeOS</p>
            <p className="muted text-[11px]">Personal command center</p>
          </div>
        </div>
        <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-1">
          {mainNav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === "/"} className={navClass}>
              <Icon name={item.icon} size={19} />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-[var(--border)] p-3">
          <div className="mb-2 flex gap-1 rounded-xl bg-[var(--card-soft)] p-1">
            {themeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => theme === option.value || setTheme(option.value)}
                title={`${option.label} theme`}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition",
                  theme === option.value
                    ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                    : "text-[var(--muted)]",
                )}
              >
                <Icon name={option.icon} size={14} />
                {option.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--primary-soft)] text-xs font-bold text-[var(--primary)]">
              {initials(user?.full_name || "Life OS")}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{user?.full_name}</p>
              <p className="muted truncate text-[11px]">{user?.email}</p>
            </div>
            <button type="button" className="icon-btn" onClick={doLogout} title="Sign out">
              <Icon name="logout" size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="lg:pl-[260px]">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)]/85 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center gap-2.5">
            <Logo size={32} />
            <div>
              <p className="text-sm font-bold leading-tight">{currentTitle}</p>
              <p className="muted text-[10px]">LifeOS</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              <Icon name={theme === "dark" ? "sun" : "moon"} size={17} />
            </button>
            <button type="button" onClick={() => navigate("/settings")} aria-label="Profile">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--primary-soft)] text-xs font-bold text-[var(--primary)]">
                {initials(user?.full_name || "Life OS")}
              </span>
            </button>
          </div>
        </header>

        <div className="mx-auto w-full max-w-6xl space-y-2 px-4 pt-3 sm:px-6">
          <InstallBanner />
          {!online && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-300/50 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
              <Icon name="alert" size={15} /> You are offline. Cached data is shown; new changes are queued.
            </div>
          )}
          {online && queued > 0 && (
            <button
              type="button"
              onClick={() => void flushQueue()}
              className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium"
            >
              <span className="flex items-center gap-2">
                <Icon name="refresh" size={15} /> {queued} change(s) waiting to sync
              </span>
              <span className="text-[var(--primary)]">Sync now</span>
            </button>
          )}
          {online && stale && (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs font-medium">
              <Icon name="clock" size={15} /> Showing saved data while reconnecting.
            </div>
          )}
        </div>

        <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 sm:px-6 lg:pb-10 lg:pt-8">
          <Outlet />
        </main>
      </div>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {bottomNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition",
                  isActive ? "text-[var(--primary)]" : "text-[var(--muted)]",
                )
              }
            >
              <Icon name={item.icon} size={20} />
              {item.label}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              "flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition",
              moreOpen ? "text-[var(--primary)]" : "text-[var(--muted)]",
            )}
          >
            <Icon name="more" size={20} />
            More
          </button>
        </div>
      </nav>

      {moreOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end bg-black/45 backdrop-blur-[2px] lg:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setMoreOpen(false);
          }}
        >
          <div className="safe-bottom max-h-[85vh] w-full overflow-y-auto rounded-t-3xl border-t border-[var(--border)] bg-[var(--surface)] p-5 animate-slide-up">
            <SheetHeader title="More" onClose={() => setMoreOpen(false)} />
            <div className="grid grid-cols-3 gap-2.5">
              {moreNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      "flex flex-col items-center gap-2 rounded-2xl border p-3 text-center text-xs font-semibold",
                      isActive
                        ? "border-transparent bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--card)]",
                    )
                  }
                >
                  <Icon name={item.icon} size={21} />
                  {item.label}
                </NavLink>
              ))}
            </div>
            {!isStandalone && (
              <button
                type="button"
                onClick={() => void installApp()}
                className="mt-3 flex w-full items-center justify-between rounded-2xl border border-[var(--border)] p-3 text-left"
              >
                <div>
                  <p className="text-sm font-semibold">Install app</p>
                  <p className="muted text-xs">
                    {installAvailable
                      ? "Add LifeOS to your home screen"
                      : isIOS
                        ? "Tap Share, then “Add to Home Screen”"
                        : "Browser menu → Install app"}
                  </p>
                </div>
                <Icon name="download" size={18} className="text-[var(--primary)]" />
              </button>
            )}
            <div className="mt-4 flex items-center justify-between rounded-2xl border border-[var(--border)] p-3">
              <div>
                <p className="text-sm font-semibold">Theme</p>
                <p className="muted text-xs">Currently {theme}</p>
              </div>
              <div className="flex gap-1 rounded-xl bg-[var(--card-soft)] p-1">
                {themeOptions.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setTheme(option.value)}
                    className={cn(
                      "rounded-lg p-2",
                      theme === option.value
                        ? "bg-[var(--surface)] text-[var(--primary)] shadow-sm"
                        : "text-[var(--muted)]",
                    )}
                    aria-label={`${option.label} theme`}
                  >
                    <Icon name={option.icon} size={16} />
                  </button>
                ))}
              </div>
            </div>
            <button type="button" onClick={doLogout} className="btn-secondary mt-3 w-full text-rose-500">
              <Icon name="logout" size={16} /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
