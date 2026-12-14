import { useCallback, useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme, type ThemeMode } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { api } from "../lib/api";
import { flushQueue, queueLength } from "../lib/offline";
import type { AgentRunResult, Reminder, TimelineList } from "../lib/types";
import { useInstallPrompt } from "../lib/useInstallPrompt";
import { cn, initials, todayISO } from "../lib/utils";
import { Icon, Logo } from "./Icon";
import { InstallBanner } from "./InstallBanner";
import { Modal, SheetHeader, Spinner } from "./ui";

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
  "/flashcards": "Flashcards",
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
                else if (item.source === "interview" || item.source === "job") navigate("/career");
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
  const [timelineUnread, setTimelineUnread] = useState(0);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickDueToday, setQuickDueToday] = useState(true);
  const [quickBusy, setQuickBusy] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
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

  useEffect(() => {
    let cancelled = false;
    const loadUnread = async () => {
      if (!navigator.onLine) return;
      try {
        const data = await api.get<TimelineList>("/timeline?status=unread&limit=1", false);
        if (!cancelled) setTimelineUnread(data.unread);
      } catch {
        /* ignore */
      }
    };
    void loadUnread();
    const timer = window.setInterval(loadUnread, 5 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [location.pathname, user?.id]);

  useEffect(() => {
    if (!user?.id || !navigator.onLine) return;
    const key = "lifeos:agent:last-run";
    const today = todayISO();
    if (localStorage.getItem(key) === today) return;
    let cancelled = false;
    void (async () => {
      try {
        const result = await api.post<AgentRunResult>("/ai/agent/run", {});
        if (cancelled) return;
        localStorage.setItem(key, today);
        if (result.count > 0) {
          push("info", `Vani prepared ${result.count} proposal(s) for your review`);
        }
      } catch {
        /* silent daily check */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (event.key === "?" && !typing) {
        event.preventDefault();
        setShortcutsOpen(true);
      } else if ((event.key === "n" || event.key === "N") && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        setQuickOpen(true);
      } else if (event.key === "/" && !typing) {
        const input = document.querySelector<HTMLInputElement>("[data-search]");
        if (input) {
          event.preventDefault();
          input.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submitQuickTask = async () => {
    const title = quickTitle.trim();
    if (!title) return;
    setQuickBusy(true);
    try {
      await api.post("/tasks", {
        title,
        priority: "Medium",
        category: "Personal",
        due_date: quickDueToday ? todayISO() : null,
      });
      push("success", "Task added");
      setQuickTitle("");
      setQuickOpen(false);
    } catch {
      push("error", "Could not add task");
    } finally {
      setQuickBusy(false);
    }
  };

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

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col border-r border-[var(--border)] bg-[var(--surface)]/85 backdrop-blur print:hidden lg:flex">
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
              {item.to === "/timeline" && timelineUnread > 0 && (
                <span className="ml-auto rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                  {timelineUnread > 99 ? "99+" : timelineUnread}
                </span>
              )}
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
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)]/85 px-4 py-3 backdrop-blur print:hidden lg:hidden">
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

        <div className="mx-auto w-full max-w-6xl space-y-2 px-4 pt-3 print:hidden sm:px-6">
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

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur print:hidden lg:hidden">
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
              "relative flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition",
              moreOpen ? "text-[var(--primary)]" : "text-[var(--muted)]",
            )}
          >
            <Icon name="more" size={20} />
            More
            {timelineUnread > 0 && (
              <span className="absolute right-1/2 top-1.5 flex h-4 min-w-4 translate-x-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold leading-none text-white">
                {timelineUnread > 99 ? "99" : timelineUnread}
              </span>
            )}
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
                      "relative flex flex-col items-center gap-2 rounded-2xl border p-3 text-center text-xs font-semibold",
                      isActive
                        ? "border-transparent bg-[var(--primary-soft)] text-[var(--primary)]"
                        : "border-[var(--border)] bg-[var(--card)]",
                    )
                  }
                >
                  <Icon name={item.icon} size={21} />
                  {item.label}
                  {item.to === "/timeline" && timelineUnread > 0 && (
                    <span className="absolute right-2 top-2 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                      {timelineUnread > 99 ? "99+" : timelineUnread}
                    </span>
                  )}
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

      <button
        type="button"
        className="btn-primary fixed bottom-20 right-4 z-40 flex h-12 w-12 items-center justify-center rounded-full p-0 shadow-lg print:hidden lg:hidden"
        onClick={() => setQuickOpen(true)}
        aria-label="Quick add task"
      >
        <Icon name="plus" size={22} />
      </button>

      {quickOpen && (
        <Modal
          open
          onClose={() => setQuickOpen(false)}
          title="Quick add task"
          subtitle="Due today by default — fine-tune it in Tasks."
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setQuickOpen(false)}>Cancel</button>
              <button type="button" className="btn-primary" disabled={quickBusy || !quickTitle.trim()} onClick={() => void submitQuickTask()}>
                {quickBusy ? <Spinner size={14} /> : <Icon name="check" size={14} />} Add task
              </button>
            </>
          }
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submitQuickTask();
            }}
          >
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[var(--muted)]">What needs to be done?</span>
              <input
                className="input"
                autoFocus
                value={quickTitle}
                onChange={(event) => setQuickTitle(event.target.value)}
                placeholder="e.g. Revise reasoning for 30 minutes"
              />
            </label>
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={quickDueToday}
                onChange={(event) => setQuickDueToday(event.target.checked)}
                className="h-4 w-4 accent-[var(--primary)]"
              />
              Due today
            </label>
          </form>
        </Modal>
      )}

      <Modal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Keyboard shortcuts"
        footer={<button type="button" className="btn-secondary" onClick={() => setShortcutsOpen(false)}>Close</button>}
      >
        <ul className="space-y-2 text-sm">
          {[
            ["?", "Show this shortcuts list"],
            ["N", "Quick add a task"],
            ["/", "Focus the search box on this page"],
            ["Esc", "Close dialogs"],
          ].map(([key, description]) => (
            <li key={key} className="flex items-center justify-between gap-3">
              <span className="muted">{description}</span>
              <kbd className="rounded-md border border-[var(--border)] bg-[var(--card-soft)] px-2 py-0.5 font-mono text-xs font-semibold">{key}</kbd>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
