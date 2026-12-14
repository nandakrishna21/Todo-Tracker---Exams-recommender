import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ProgressBar, Ring, Skeleton } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { api, isOfflineError } from "../lib/api";
import type { DashboardData } from "../lib/types";
import { useApi } from "../lib/useApi";
import { cn, formatDate, formatShortDate, formatTime12, minutesToHm, priorityClass } from "../lib/utils";

function CardHeader({ title, icon, link, linkLabel = "View all" }: { title: string; icon: string; link?: string; linkLabel?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Icon name={icon} size={17} className="text-[var(--primary)]" />
        <h2 className="section-title">{title}</h2>
      </div>
      {link && (
        <Link to={link} className="text-xs font-semibold text-[var(--primary)] hover:underline">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

function CheckCircle({
  checked,
  busy,
  onClick,
  label,
}: {
  checked: boolean;
  busy?: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-label={label}
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition active:scale-95",
        checked
          ? "border-emerald-500 bg-emerald-500 text-white"
          : "border-[var(--border)] text-transparent hover:border-emerald-400",
      )}
    >
      {busy ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Icon name="check" size={13} strokeWidth={3} />}
    </button>
  );
}

function MorningBrief({ titles }: { titles: string[] }) {
  const [weather, setWeather] = useState<string | null>(null);
  const { data: aiStatus } = useApi<{ pending_actions?: number }>("/ai/status", [], false);

  useEffect(() => {
    let cancelled = false;
    const load = async (lat: number, lon: number) => {
      try {
        const response = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`,
        );
        if (!response.ok || cancelled) return;
        const payload = (await response.json()) as {
          current?: { temperature_2m?: number; weather_code?: number };
        };
        const temp = payload.current?.temperature_2m;
        const code = payload.current?.weather_code;
        if (typeof temp !== "number") return;
        const label =
          code === undefined
            ? ""
            : code === 0
              ? "clear"
              : code <= 3
                ? "partly cloudy"
                : code <= 48
                  ? "foggy"
                  : code <= 67
                    ? "rainy"
                    : code <= 77
                      ? "snowy"
                      : code <= 82
                        ? "rainy"
                        : "stormy";
        if (!cancelled) setWeather(`${Math.round(temp)}°C ${label}`.trim());
      } catch {
        /* weather optional */
      }
    };
    const cached = localStorage.getItem("lifeos:geo");
    if (cached) {
      try {
        const { lat, lon } = JSON.parse(cached) as { lat: number; lon: number };
        void load(lat, lon);
        return;
      } catch {
        /* fall through */
      }
    }
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude } = position.coords;
          try {
            localStorage.setItem("lifeos:geo", JSON.stringify({ lat: latitude, lon: longitude }));
          } catch {
            /* ignore */
          }
          void load(latitude, longitude);
        },
        () => undefined,
        { timeout: 4000 },
      );
    }
    return () => {
      cancelled = true;
    };
  }, []);

  const pending = aiStatus?.pending_actions ?? 0;
  if (!titles.length && !weather && !pending) return null;

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="section-title">Morning brief</p>
        {weather && <span className="text-xs font-semibold">{weather}</span>}
        {pending > 0 && (
          <Link to="/ai" className="text-xs font-semibold text-amber-600 hover:underline dark:text-amber-300">
            {pending} agent proposal(s) waiting
          </Link>
        )}
      </div>
      {titles.length > 0 ? (
        <ul className="muted mt-2 list-disc space-y-1 pl-5 text-sm">
          {titles.map((title) => (
            <li key={title}>{title}</li>
          ))}
        </ul>
      ) : (
        <p className="muted mt-2 text-sm">Your top list is clear. A clean slate — make it count.</p>
      )}
    </section>
  );
}

export function HomePage() {
  const { data, loading, error, reload } = useApi<DashboardData>("/dashboard");
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);
  const [onboarded, setOnboarded] = useState(() => localStorage.getItem("lifeos:onboarded") === "1");

  const run = async (key: string, action: () => Promise<unknown>, success?: string) => {
    setBusy(key);
    try {
      await action();
      if (success) toast.success(success);
      reload();
    } catch (err) {
      if (isOfflineError(err)) toast.info("You are offline. Changes will sync when you reconnect.");
      else toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-48 w-full rounded-3xl" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="card p-6 text-center">
        <p className="font-semibold">Could not load your dashboard</p>
        <p className="muted mt-1 text-sm">{error}</p>
        <button type="button" className="btn-secondary mt-4" onClick={reload}>
          <Icon name="refresh" size={16} /> Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { progress, tasks, habits, study, upcoming_exams, upcoming_interviews, followups, reminders, goals, routine, priorities, alerts } = data;
  const studyPct = study.daily_target ? Math.min(100, Math.round((study.today_minutes / study.daily_target) * 100)) : 0;
  const weekPct = study.weekly_target ? Math.min(100, Math.round((study.week_minutes / study.weekly_target) * 100)) : 0;
  const openTasks = tasks.items.filter((task) => task.status !== "Completed").slice(0, 6);

  return (
    <div className="space-y-4">
      {!onboarded && (
        <section className="card border-l-4 p-4" style={{ borderLeftColor: "var(--primary)" }}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold">Welcome to LifeOS</p>
              <p className="muted mt-1 text-xs">Three quick ways to get started:</p>
            </div>
            <button
              type="button"
              className="icon-btn h-7 w-7 shrink-0"
              aria-label="Dismiss welcome tips"
              onClick={() => {
                localStorage.setItem("lifeos:onboarded", "1");
                setOnboarded(true);
              }}
            >
              <Icon name="x" size={14} />
            </button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {[
              { to: "/tasks", icon: "tasks", title: "Add today’s tasks", hint: "Tap the + button anywhere to add fast." },
              { to: "/habits", icon: "habits", title: "Log a habit", hint: "See the 12-month heatmap on each habit." },
              { to: "/timeline", icon: "clock", title: "Follow job updates", hint: "YouTube channels and manual updates in one feed." },
            ].map((tip) => (
              <Link key={tip.to} to={tip.to} className="rounded-xl bg-[var(--card-soft)] p-3 hover:ring-2 hover:ring-[var(--primary)]/40">
                <Icon name={tip.icon} size={17} className="text-[var(--primary)]" />
                <p className="mt-1.5 text-sm font-semibold">{tip.title}</p>
                <p className="muted text-[11px]">{tip.hint}</p>
              </Link>
            ))}
          </div>
          <p className="muted mt-2 text-[11px]">Tip: press ? anywhere for keyboard shortcuts, and enable push in Settings for closed-app reminders.</p>
        </section>
      )}

      <MorningBrief titles={openTasks.slice(0, 3).map((task) => task.title)} />

      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 p-5 text-white shadow-lg shadow-indigo-600/20 sm:p-6">
        <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-white/70">
              {data.day} · {formatDate(data.date)}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{data.greeting}</h1>
            <p className="mt-1.5 max-w-md text-sm text-white/80">{data.motivational_message}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur">
                {progress.tasks_completed}/{progress.tasks_total} tasks
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur">
                {progress.habits_completed}/{progress.habits_total} habits
              </span>
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur">
                {minutesToHm(study.today_minutes)} studied
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            <Ring value={progress.percent} size={104} stroke={10} color="white" track="rgba(255,255,255,0.22)">
              <span className="text-2xl font-extrabold">{progress.percent}%</span>
              <span className="text-[10px] uppercase tracking-wide text-white/70">today</span>
            </Ring>
          </div>
        </div>
      </section>

      {alerts.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {alerts.slice(0, 4).map((alert, index) => (
            <Link
              key={`${alert.type}-${index}`}
              to={alert.link}
              className="flex items-center gap-2.5 rounded-2xl border border-amber-300/50 bg-amber-500/10 px-3.5 py-2.5 text-sm font-medium text-amber-800 transition hover:bg-amber-500/15 dark:text-amber-300"
            >
              <Icon name={alert.type === "overdue" ? "clock" : alert.type === "exam" ? "exam" : "career"} size={16} />
              <span className="flex-1">{alert.title}</span>
              <Icon name="chevron-right" size={16} />
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-4 sm:p-5 lg:col-span-2">
          <CardHeader title="Today's priorities" icon="flame" link="/tasks" />
          {priorities.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl bg-[var(--card-soft)] p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
                <Icon name="check" size={20} />
              </span>
              <div>
                <p className="text-sm font-semibold">No high-priority tasks</p>
                <p className="muted text-xs">Add something meaningful for today.</p>
              </div>
              <Link to="/tasks" className="btn-primary ml-auto shrink-0 px-3 py-1.5 text-xs">
                Add task
              </Link>
            </div>
          ) : (
            <div className="space-y-2">
              {priorities.map((task) => (
                <div key={task.id} className="list-row">
                  <CheckCircle
                    checked={task.status === "Completed"}
                    busy={busy === `task-${task.id}`}
                    onClick={() => run(`task-${task.id}`, () => api.post(`/tasks/${task.id}/complete`), "Task completed")}
                    label={`Complete ${task.title}`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{task.title}</p>
                    <p className="muted text-xs">
                      {task.due_date ? formatShortDate(task.due_date) : "No due date"} · {task.status}
                    </p>
                  </div>
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", priorityClass(task.priority))}>
                    {task.priority}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5">
            <CardHeader title="Today's tasks" icon="tasks" link="/tasks" />
            {openTasks.length === 0 ? (
              <p className="muted rounded-xl bg-[var(--card-soft)] p-3 text-sm">
                Nothing pending for today. {data.tomorrow_task_count > 0 && `${data.tomorrow_task_count} task(s) lined up for tomorrow.`}
              </p>
            ) : (
              <div className="space-y-1.5">
                {openTasks.map((task) => (
                  <div key={task.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition hover:bg-[var(--card-soft)]">
                    <CheckCircle
                      checked={task.status === "Completed"}
                      busy={busy === `task-${task.id}`}
                      onClick={() => run(`task-${task.id}`, () => api.post(`/tasks/${task.id}/complete`), "Task completed")}
                      label={`Complete ${task.title}`}
                    />
                    <p className="min-w-0 flex-1 truncate text-sm">{task.title}</p>
                    <span className="muted shrink-0 text-[11px]">{task.estimated_minutes ? minutesToHm(task.estimated_minutes) : ""}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3 flex items-center justify-between rounded-xl bg-[var(--card-soft)] px-3 py-2 text-xs">
              <span className="muted">{tasks.overdue} overdue · {tasks.pending} pending</span>
              <button type="button" className="font-semibold text-[var(--primary)]" onClick={() => navigate("/tasks")}>
                Open tasks
              </button>
            </div>
          </div>
        </section>

        <div className="space-y-4">
          <section className="card p-4 sm:p-5">
            <CardHeader title="Habits" icon="habits" link="/habits" />
            {habits.items.length === 0 ? (
              <p className="muted text-sm">No habits yet. Build your first streak.</p>
            ) : (
              <div className="space-y-1.5">
                {habits.items.slice(0, 6).map((habit) => (
                  <div key={habit.id} className="flex items-center gap-2.5 rounded-xl px-1 py-1.5">
                    <button
                      type="button"
                      disabled={busy === `habit-${habit.id}`}
                      onClick={() =>
                        run(
                          `habit-${habit.id}`,
                          () =>
                            api.post(`/habits/${habit.id}/logs`, {
                              status: habit.status === "completed" ? "skipped" : "completed",
                            }),
                          habit.status === "completed" ? "Marked as skipped" : "Habit completed",
                        )
                      }
                      aria-label={`Toggle ${habit.name}`}
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition",
                        habit.status === "completed"
                          ? "border-emerald-500 bg-emerald-500 text-white"
                          : "border-[var(--border)] text-transparent",
                      )}
                    >
                      <Icon name="check" size={14} strokeWidth={3} />
                    </button>
                    <span className="min-w-0 flex-1 truncate text-sm">{habit.name}</span>
                    {habit.streak > 0 && (
                      <span className="flex items-center gap-0.5 text-[11px] font-semibold text-amber-500">
                        <Icon name="flame" size={12} /> {habit.streak}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="muted">{habits.completed}/{habits.total} done today</span>
                <span className="font-semibold">{habits.total ? Math.round((habits.completed / habits.total) * 100) : 0}%</span>
              </div>
              <ProgressBar value={habits.total ? (habits.completed / habits.total) * 100 : 0} color="var(--success)" />
            </div>
          </section>

          <section className="card p-4 sm:p-5">
            <CardHeader title="Study focus" icon="book" link="/exams" linkLabel="Study" />
            <div className="flex items-center gap-4">
              <Ring value={studyPct} size={78} stroke={8} color="var(--primary)">
                <span className="text-sm font-bold">{studyPct}%</span>
              </Ring>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold">{minutesToHm(study.today_minutes)}</p>
                <p className="muted text-xs">of {minutesToHm(study.daily_target)} daily target</p>
              </div>
            </div>
            <div className="mt-3 space-y-2">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="muted">This week</span>
                  <span className="font-medium">{minutesToHm(study.week_minutes)} / {minutesToHm(study.weekly_target)}</span>
                </div>
                <ProgressBar value={weekPct} color="var(--primary)" />
              </div>
            </div>
            <Link to="/exams" className="btn-secondary mt-3 w-full py-2 text-xs">
              <Icon name="clock" size={14} /> Log a study session
            </Link>
          </section>
        </div>

        <section className="card p-4 sm:p-5 lg:col-span-2">
          <CardHeader title="Today's routine" icon="clock" link="/habits" linkLabel="Routines" />
          {routine.items.length === 0 ? (
            <p className="muted rounded-xl bg-[var(--card-soft)] p-3 text-sm">
              No routine blocks for today. Create a morning or evening routine to anchor your day.
            </p>
          ) : (
            <div className="relative space-y-1 pl-4">
              <span className="absolute inset-y-1 left-[5px] w-px bg-[var(--border)]" />
              {routine.items.map((item) => (
                <div key={item.id} className="relative flex items-center gap-3 py-1">
                  <span
                    className={cn(
                      "absolute -left-4 flex h-2.5 w-2.5 items-center justify-center rounded-full border-2",
                      item.completed ? "border-emerald-500 bg-emerald-500" : "border-[var(--border)] bg-[var(--card)]",
                    )}
                  />
                  <div className="w-[74px] shrink-0 text-[11px] font-medium text-[var(--muted)]">
                    {formatTime12(item.start_time)}
                  </div>
                  <button
                    type="button"
                    disabled={busy === `routine-${item.id}`}
                    onClick={() =>
                      run(
                        `routine-${item.id}`,
                        () => api.post(`/routines/activities/${item.id}/toggle`, { completed: !item.completed }),
                        item.completed ? "Marked not done" : "Routine step done",
                      )
                    }
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-left text-sm transition hover:bg-[var(--card-soft)]"
                  >
                    <span className={cn("truncate", item.completed && "line-through opacity-60")}>{item.title}</span>
                    <Icon name={item.completed ? "check" : "circle"} size={16} className={item.completed ? "text-emerald-500" : "text-[var(--border)]"} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card p-4 sm:p-5">
          <CardHeader title="Upcoming exams" icon="exam" link="/exams" />
          {upcoming_exams.length === 0 ? (
            <p className="muted text-sm">No exam dates yet. Add your target exams.</p>
          ) : (
            <div className="space-y-2">
              {upcoming_exams.map((exam) => (
                <Link key={exam.id} to={`/exams/${exam.id}`} className="block rounded-xl border border-[var(--border)] p-3 transition hover:bg-[var(--card-soft)]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 flex-1 truncate text-sm font-semibold">{exam.name}</p>
                    <span className="chip chip-primary shrink-0">{exam.days_left}d left</span>
                  </div>
                  <p className="muted mt-1 text-xs">
                    {exam.exam_date ? formatDate(exam.exam_date) : "Date TBA"}
                    {exam.application_deadline && ` · Apply by ${formatShortDate(exam.application_deadline)}`}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card p-4 sm:p-5">
          <CardHeader title="Career" icon="career" link="/career" />
          <div className="space-y-2">
            {upcoming_interviews.slice(0, 3).map((interview) => (
              <div key={`i-${interview.id}`} className="rounded-xl border border-[var(--border)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-semibold">{interview.company}</p>
                  <span className="chip">{interview.days_left === 0 ? "Today" : `${interview.days_left}d`}</span>
                </div>
                <p className="muted text-xs">{interview.round} · {formatDate(interview.interview_date)} at {formatTime12(interview.interview_time)}</p>
              </div>
            ))}
            {followups.slice(0, 3).map((job) => (
              <div key={`f-${job.id}`} className="rounded-xl border border-amber-300/50 bg-amber-500/10 p-2.5">
                <p className="truncate text-sm font-semibold">Follow up: {job.company}</p>
                <p className="muted text-xs">{job.job_title} · {formatShortDate(job.follow_up_date)}</p>
              </div>
            ))}
            {upcoming_interviews.length === 0 && followups.length === 0 && (
              <p className="muted text-sm">No interviews or follow-ups scheduled.</p>
            )}
          </div>
        </section>

        <section className="card p-4 sm:p-5">
          <CardHeader title="Goals" icon="goals" link="/goals" />
          {goals.length === 0 ? (
            <p className="muted text-sm">Set a goal to give your days direction.</p>
          ) : (
            <div className="space-y-3">
              {goals.map((goal) => (
                <div key={goal.id}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{goal.title}</span>
                    <span className="muted shrink-0">{goal.progress_percentage}%</span>
                  </div>
                  <ProgressBar value={goal.progress_percentage} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card p-4 sm:p-5">
          <CardHeader title="Reminders" icon="bell" link="/calendar" />
          {reminders.length === 0 ? (
            <p className="muted text-sm">No reminders coming up.</p>
          ) : (
            <div className="space-y-2">
              {reminders.map((reminder) => (
                <div key={reminder.id} className="flex items-start gap-2.5 rounded-xl bg-[var(--card-soft)] p-2.5">
                  <Icon name="bell" size={15} className="mt-0.5 shrink-0 text-[var(--primary)]" />
                  <div className="min-w-0">
                    <p className="truncate text-sm">{reminder.title}</p>
                    <p className="muted text-[11px]">{formatDate(reminder.remind_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3">
        <p className="muted text-xs">
          Tomorrow: {data.tomorrow_task_count} task(s) planned · Keep the momentum going.
        </p>
        <div className="flex gap-2">
          <Link to="/ai" className="btn-secondary px-3 py-1.5 text-xs">
            <Icon name="ai" size={14} /> Ask your coach
          </Link>
          <Link to="/analytics" className="btn-ghost px-2 py-1.5 text-xs">
            Review progress
          </Link>
        </div>
      </div>

      {user && (
        <p className="px-1 text-center text-[10px] text-[var(--muted)]">
          Signed in as {user.email} · Data synced to your server
        </p>
      )}
    </div>
  );
}
