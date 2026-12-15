import { useEffect, useState, type FormEvent } from "react";
import { Icon } from "../components/Icon";
import { HabitHeatmap } from "../components/HabitHeatmap";
import {
  ConfirmDialog,
  DetailRow,
  EmptyState,
  ErrorState,
  Field,
  LoadingList,
  Modal,
  PageHeader,
  ProgressBar,
  Ring,
  Spinner,
  Tabs,
  Toggle,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { api, isOfflineError } from "../lib/api";
import { enqueueOperation } from "../lib/offline";
import type { Habit, HabitHistory, HabitList, Routine, TodayRoutine } from "../lib/types";
import { useApi } from "../lib/useApi";
import { addDays, cn, formatDateTime, formatShortDate, formatTime12, todayISO, weekdayName } from "../lib/utils";

const HABIT_CATEGORIES = ["Personal", "Health", "Fitness", "Learning", "Career", "Finance", "Other"];
const HABIT_ICONS = [
  { value: "flame", label: "Flame" },
  { value: "book", label: "Book" },
  { value: "brain", label: "Mind" },
  { value: "shield", label: "Shield" },
  { value: "tasks", label: "Checklist" },
  { value: "habits", label: "Repeat" },
  { value: "sun", label: "Morning" },
  { value: "moon", label: "Evening" },
  { value: "goals", label: "Target" },
  { value: "clock", label: "Time" },
];

function habitIcon(name: string): string {
  const map: Record<string, string> = {
    sparkles: "ai",
    activity: "flame",
    dumbbell: "flame",
    run: "flame",
    water: "shield",
    droplet: "shield",
    apple: "shield",
    heart: "shield",
    book: "book",
    "book-open": "book",
    brain: "brain",
    meditation: "brain",
    yoga: "brain",
    check: "tasks",
    checklist: "tasks",
    repeat: "habits",
    sun: "sun",
    sunrise: "sun",
    moon: "moon",
    target: "goals",
    clock: "clock",
  };
  return map[name] || (HABIT_ICONS.some((item) => item.value === name) ? name : "flame");
}

function HabitForm({ habit, onClose, onSaved }: { habit: Habit | "new"; onClose: () => void; onSaved: () => void }) {
  const isNew = habit === "new";
  const toast = useToast();
  const [name, setName] = useState(isNew ? "" : habit.name);
  const [description, setDescription] = useState(isNew ? "" : habit.description);
  const [category, setCategory] = useState(isNew ? "Personal" : habit.category);
  const [icon, setIcon] = useState(isNew ? "flame" : habit.icon);
  const [frequency, setFrequency] = useState(isNew ? "daily" : habit.frequency);
  const [target, setTarget] = useState(isNew ? "7" : String(habit.target_per_week));
  const [preferredTime, setPreferredTime] = useState(isNew ? "" : habit.preferred_time?.slice(0, 5) || "");
  const [reminder, setReminder] = useState(isNew ? "" : habit.reminder_at?.slice(0, 16) || "");
  const [startDate, setStartDate] = useState(isNew ? todayISO() : habit.start_date);
  const [active, setActive] = useState(isNew ? true : habit.is_active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      name: name.trim(),
      description,
      category,
      icon,
      frequency,
      target_per_week: Math.max(1, Math.min(7, Number(target) || 7)),
      preferred_time: preferredTime ? `${preferredTime}:00` : null,
      reminder_at: reminder || null,
      start_date: startDate || null,
      is_active: active,
    };
    try {
      if (isNew) await api.post("/habits", payload);
      else await api.patch(`/habits/${habit.id}`, payload);
      toast.success(isNew ? "Habit created" : "Habit updated");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save habit");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={isNew ? "New habit" : "Edit habit"}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="habit-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} {isNew ? "Create habit" : "Save"}</button>
        </>
      }
    >
      <form id="habit-form" onSubmit={submit} className="space-y-3">
        <Field label="Habit name">
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Read 20 pages" required autoFocus />
        </Field>
        <Field label="Description">
          <textarea className="input min-h-[60px]" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
              {HABIT_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Icon">
            <select className="input" value={icon} onChange={(event) => setIcon(event.target.value)}>
              {HABIT_ICONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </Field>
          <Field label="Frequency">
            <select className="input" value={frequency} onChange={(event) => setFrequency(event.target.value)}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
          </Field>
          <Field label="Target per week">
            <input type="number" min={1} max={7} className="input" value={target} onChange={(event) => setTarget(event.target.value)} />
          </Field>
          <Field label="Preferred time">
            <input type="time" className="input" value={preferredTime} onChange={(event) => setPreferredTime(event.target.value)} />
          </Field>
          <Field label="Start date">
            <input type="date" className="input" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </Field>
        </div>
        <Field label="Reminder">
          <input type="datetime-local" className="input" value={reminder} onChange={(event) => setReminder(event.target.value)} />
        </Field>
        <Toggle checked={active} onChange={setActive} label="Active habit" description="Inactive habits are hidden from today's list." />
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

function HabitDetailModal({
  habit,
  onClose,
  onEdit,
  onDelete,
  onHistory,
}: {
  habit: Habit;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onHistory: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={habit.name}
      subtitle={habit.description || "No description yet."}
      footer={
        <>
          <button type="button" className="btn-ghost text-rose-500" onClick={onDelete}>
            <Icon name="trash" size={14} /> Delete
          </button>
          <button type="button" className="btn-secondary" onClick={onHistory}>
            <Icon name="calendar" size={14} /> History
          </button>
          <button type="button" className="btn-primary" onClick={onEdit}>
            <Icon name="edit" size={14} /> Edit
          </button>
        </>
      }
    >
      <div>
        <DetailRow label="Category">{habit.category}</DetailRow>
        <DetailRow label="Frequency">
          {habit.frequency === "daily" ? "Every day" : `${habit.target_per_week}× per week`}
        </DetailRow>
        <DetailRow label="Preferred time">
          {habit.preferred_time ? formatTime12(habit.preferred_time.slice(0, 5)) : "—"}
        </DetailRow>
        <DetailRow label="Reminder">
          {habit.reminder_at ? formatDateTime(habit.reminder_at) : "Not set"}
        </DetailRow>
        <DetailRow label="Started">{formatShortDate(habit.start_date)}</DetailRow>
        <DetailRow label="Status">
          {habit.stats.paused
            ? `Paused until ${habit.paused_until ? formatShortDate(habit.paused_until) : ""}`
            : habit.is_active
              ? "Active"
              : "Inactive"}
        </DetailRow>
        <DetailRow label="Current streak">{habit.stats.current_streak} day(s)</DetailRow>
        <DetailRow label="Longest streak">{habit.stats.longest_streak} day(s)</DetailRow>
        <DetailRow label="Last 30 days">{habit.stats.completion_percent_30d}%</DetailRow>
        <DetailRow label="This week">
          {habit.stats.weekly_completed} done · {habit.stats.weekly_percent}%
        </DetailRow>
        <DetailRow label="Today">{habit.stats.today_status || "Not logged yet"}</DetailRow>
      </div>
    </Modal>
  );
}

function RoutineDetailModal({
  routine,
  onClose,
  onEdit,
  onDelete,
}: {
  routine: Routine;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={routine.name}
      subtitle={routine.description || "No description yet."}
      footer={
        <>
          <button type="button" className="btn-ghost text-rose-500" onClick={onDelete}>
            <Icon name="trash" size={14} /> Delete
          </button>
          <button type="button" className="btn-primary" onClick={onEdit}>
            <Icon name="edit" size={14} /> Edit
          </button>
        </>
      }
    >
      <div>
        <DetailRow label="Schedule">{routine.weekdays.map(weekdayName).join(", ") || "Every day"}</DetailRow>
        <DetailRow label="Status">{routine.is_active ? "Active" : "Inactive"}</DetailRow>
        <DetailRow label="Activities">{routine.activities.length}</DetailRow>
      </div>
      <div className="mt-3 space-y-1.5">
        {routine.activities.map((activity) => (
          <div key={activity.id} className="flex items-center gap-2.5 rounded-xl bg-[var(--card-soft)] px-3 py-2 text-sm">
            <span className="muted w-[110px] shrink-0 text-xs font-semibold">
              {formatTime12(activity.start_time.slice(0, 5))} – {formatTime12(activity.end_time.slice(0, 5))}
            </span>
            <span className="min-w-0 flex-1 font-medium">{activity.title}</span>
          </div>
        ))}
        {routine.activities.length === 0 && <p className="muted text-sm">No activities in this routine yet.</p>}
      </div>
    </Modal>
  );
}

function HabitCard({
  habit,
  selectedDate,
  onEdit,
  onDelete,
  onLog,
  onHistory,
  onDetail,
  busy,
}: {
  habit: Habit;
  selectedDate: string;
  onEdit: () => void;
  onDelete: () => void;
  onLog: (status: string) => void;
  onHistory: () => void;
  onDetail: () => void;
  busy: string | null;
}) {
  const logMap = new Map(habit.logs.map((log) => [log.date, log.status]));
  const status = logMap.get(selectedDate) || null;
  const last7 = Array.from({ length: 7 }, (_, index) => addDays(todayISO(), -6 + index));
  const isBusy = busy === `habit-${habit.id}`;

  return (
    <div className={cn("card p-3.5", !habit.is_active && "opacity-60")}>
      <div className="flex items-center gap-3">
        <div
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3"
          onClick={onDetail}
          role="button"
          aria-label={`View ${habit.name} details`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]">
            <Icon name={habitIcon(habit.icon)} size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-sm font-semibold">{habit.name}</p>
              {habit.stats.current_streak > 0 && (
                <span className="flex shrink-0 items-center gap-0.5 text-[11px] font-bold text-amber-500">
                  <Icon name="flame" size={12} /> {habit.stats.current_streak}
                </span>
              )}
            </div>
            <p className="muted text-[11px]">
            {habit.stats.paused ? "Paused · " : ""}
            {habit.category} · {habit.frequency === "daily" ? "Every day" : `${habit.target_per_week}× / week`}
            {habit.preferred_time ? ` · ${formatTime12(habit.preferred_time.slice(0, 5))}` : ""}
          </p>
          {(() => {
            const milestones = [7, 30, 90, 180, 365];
            const earned = milestones.filter((days) => habit.stats.longest_streak >= days);
            const next = milestones.find((days) => habit.stats.longest_streak < days);
            if (!earned.length && habit.stats.longest_streak === 0) return null;
            return (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {earned.map((days) => (
                  <span key={days} className="chip px-1.5 py-0 text-[10px] font-bold text-amber-600 dark:text-amber-300" title={`${days}-day streak badge`}>
                    <Icon name="flame" size={10} /> {days}d badge
                  </span>
                ))}
                {next && <span className="muted text-[10px]">Next badge: {next}d</span>}
                <button
                  type="button"
                  className="chip px-1.5 py-0 text-[10px] font-semibold text-[var(--primary)]"
                  onClick={(event) => {
                    event.stopPropagation();
                    const text = `${habit.name}: ${habit.stats.current_streak}-day streak (best ${habit.stats.longest_streak}) — LifeOS`;
                    void navigator.clipboard?.writeText(text).catch(() => undefined);
                  }}
                >
                  Share streak
                </button>
              </div>
            );
          })()}
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" className="icon-btn h-8 w-8" onClick={onHistory} aria-label="View habit history"><Icon name="calendar" size={14} /></button>
          <button type="button" className="icon-btn h-8 w-8" onClick={onEdit} aria-label="Edit habit"><Icon name="edit" size={14} /></button>
          <button type="button" className="icon-btn h-8 w-8 hover:text-rose-500" onClick={onDelete} aria-label="Delete habit"><Icon name="trash" size={14} /></button>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {last7.map((date) => {
            const done = logMap.get(date) === "completed";
            const skipped = logMap.get(date) === "skipped";
            return (
              <span
                key={date}
                title={date}
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full text-[9px] font-bold",
                  done ? "bg-emerald-500 text-white" : skipped ? "bg-amber-500/20 text-amber-600" : "bg-[var(--card-soft)] text-[var(--muted)]",
                )}
              >
                {done ? "✓" : new Date(`${date}T12:00:00`).getDate()}
              </span>
            );
          })}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-full border-2 transition",
              status === "completed" ? "border-emerald-500 bg-emerald-500 text-white" : "border-[var(--border)] text-[var(--muted)] hover:border-emerald-400",
            )}
            disabled={isBusy}
            onClick={() => onLog(status === "completed" ? "skipped" : "completed")}
            aria-label={status === "completed" ? "Mark skipped" : "Mark completed"}
          >
            {isBusy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Icon name="check" size={17} strokeWidth={2.5} />}
          </button>
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <ProgressBar value={habit.stats.weekly_percent} className="h-1.5" color="var(--success)" />
        <span className="muted shrink-0 text-[10px]">{habit.stats.weekly_completed}/{habit.target_per_week} this week</span>
      </div>
    </div>
  );
}

function HabitHistoryModal({
  habit,
  onClose,
  onChanged,
}: {
  habit: Habit;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<HabitHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pauseUntil, setPauseUntil] = useState("");
  const [savingPause, setSavingPause] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api.get<HabitHistory>(`/habits/${habit.id}/history?days=364`);
      setData(result);
      setPauseUntil(result.paused_until || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load history");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [habit.id]);

  const statuses: Record<string, string> = {};
  for (const log of data?.logs ?? []) statuses[log.date] = log.status;

  const nextStatus = (current: string | undefined) =>
    current === "completed" ? "skipped" : current === "skipped" ? "missed" : "completed";

  const toggleDay = async (date: string) => {
    const status = nextStatus(statuses[date]);
    try {
      await api.post(`/habits/${habit.id}/logs`, { date, status });
      toast.success(`${date} → ${status}`);
      await load();
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update day");
    }
  };

  const savePause = async (value: string | null) => {
    setSavingPause(true);
    try {
      await api.patch(`/habits/${habit.id}`, { paused_until: value || null });
      toast.success(value ? "Habit paused" : "Habit resumed");
      setPauseUntil(value || "");
      await load();
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update pause");
    } finally {
      setSavingPause(false);
    }
  };

  return (
    <Modal open onClose={onClose} wide title={`${habit.name} · History`} footer={<button type="button" className="btn-secondary" onClick={onClose}>Close</button>}>
      {loading && !data ? (
        <LoadingList rows={3} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[var(--card-soft)] p-2.5 text-center">
              <p className="text-lg font-bold text-amber-500">{data.stats.current_streak}</p>
              <p className="muted text-[10px] font-semibold uppercase">Current streak</p>
            </div>
            <div className="rounded-xl bg-[var(--card-soft)] p-2.5 text-center">
              <p className="text-lg font-bold">{data.stats.longest_streak}</p>
              <p className="muted text-[10px] font-semibold uppercase">Longest</p>
            </div>
            <div className="rounded-xl bg-[var(--card-soft)] p-2.5 text-center">
              <p className="text-lg font-bold text-emerald-500">{data.stats.completion_percent_30d}%</p>
              <p className="muted text-[10px] font-semibold uppercase">Last 30 days</p>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] p-3">
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Pause until" className="flex-1">
                <input type="date" className="input" value={pauseUntil} onChange={(event) => setPauseUntil(event.target.value)} />
              </Field>
              <button type="button" className="btn-secondary" disabled={savingPause || !pauseUntil} onClick={() => void savePause(pauseUntil)}>
                {savingPause ? <Spinner size={14} /> : null} Save pause
              </button>
              {data.paused_until && (
                <button type="button" className="btn-ghost text-xs" disabled={savingPause} onClick={() => void savePause(null)}>
                  Resume now
                </button>
              )}
            </div>
            <p className="muted mt-1.5 text-[11px]">
              Paused days are not marked missed and do not break your streak.
            </p>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">Last 12 months</p>
            <HabitHeatmap
              start={data.start}
              end={data.end}
              today={data.today}
              statuses={statuses}
              onSelect={(date) => void toggleDay(date)}
            />
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

interface ActivityDraft {
  id?: number;
  title: string;
  start_time: string;
  end_time: string;
}

function RoutineForm({ routine, onClose, onSaved }: { routine: Routine | "new"; onClose: () => void; onSaved: () => void }) {
  const isNew = routine === "new";
  const toast = useToast();
  const [name, setName] = useState(isNew ? "" : routine.name);
  const [description, setDescription] = useState(isNew ? "" : routine.description);
  const [weekdays, setWeekdays] = useState<number[]>(isNew ? [0, 1, 2, 3, 4, 5, 6] : routine.weekdays);
  const [active, setActive] = useState(isNew ? true : routine.is_active);
  const [activities, setActivities] = useState<ActivityDraft[]>(
    isNew ? [{ title: "Wake up", start_time: "06:00", end_time: "06:30" }] : routine.activities.map((item) => ({ ...item })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const toggleDay = (day: number) => {
    setWeekdays((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day].sort()));
  };

  const updateActivity = (index: number, patch: Partial<ActivityDraft>) => {
    setActivities((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (weekdays.length === 0) {
      setError("Pick at least one weekday.");
      return;
    }
    setBusy(true);
    setError("");
    const payload = {
      name: name.trim(),
      description,
      weekdays,
      is_active: active,
      activities: activities
        .filter((item) => item.title.trim())
        .map((item, index) => ({
          ...(item.id ? { id: item.id } : {}),
          title: item.title.trim(),
          start_time: item.start_time || "06:00",
          end_time: item.end_time || "06:30",
          sort_order: index,
        })),
    };
    try {
      if (isNew) await api.post("/routines", payload);
      else await api.patch(`/routines/${routine.id}`, payload);
      toast.success(isNew ? "Routine created" : "Routine updated");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save routine");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} wide title={isNew ? "New routine" : "Edit routine"}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="routine-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} {isNew ? "Create routine" : "Save"}</button>
        </>
      }
    >
      <form id="routine-form" onSubmit={submit} className="space-y-3">
        <Field label="Routine name">
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Morning routine" required autoFocus />
        </Field>
        <Field label="Description">
          <input className="input" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <div>
          <span className="label">Repeats on</span>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleDay(day)}
                className={cn(
                  "h-9 w-10 rounded-xl border text-xs font-semibold transition",
                  weekdays.includes(day)
                    ? "border-transparent bg-[var(--primary)] text-white"
                    : "border-[var(--border)] text-[var(--muted)]",
                )}
              >
                {weekdayName(day)}
              </button>
            ))}
          </div>
        </div>
        <Toggle checked={active} onChange={setActive} label="Active" />
        <div>
          <span className="label">Activities</span>
          <div className="space-y-2">
            {activities.map((activity, index) => (
              <div key={activity.id ?? index} className="rounded-xl border border-[var(--border)] p-2.5">
                <div className="flex gap-2">
                  <input
                    className="input py-2 text-sm"
                    value={activity.title}
                    onChange={(event) => updateActivity(index, { title: event.target.value })}
                    placeholder="Activity"
                  />
                  <button type="button" className="icon-btn h-[38px] w-[38px] shrink-0 hover:text-rose-500" onClick={() => setActivities((current) => current.filter((_, i) => i !== index))} aria-label="Remove activity">
                    <Icon name="x" size={15} />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <input type="time" className="input py-1.5 text-xs" value={activity.start_time.slice(0, 5)} onChange={(event) => updateActivity(index, { start_time: event.target.value })} />
                  <input type="time" className="input py-1.5 text-xs" value={activity.end_time.slice(0, 5)} onChange={(event) => updateActivity(index, { end_time: event.target.value })} />
                </div>
              </div>
            ))}
          </div>
          <button type="button" className="btn-ghost mt-2 text-xs" onClick={() => setActivities((current) => [...current, { title: "", start_time: "07:00", end_time: "07:30" }])}>
            <Icon name="plus" size={14} /> Add activity
          </button>
        </div>
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

export function HabitsPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"habits" | "routines">("habits");
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [habitForm, setHabitForm] = useState<Habit | "new" | null>(null);
  const [routineForm, setRoutineForm] = useState<Routine | "new" | null>(null);
  const [deletingHabit, setDeletingHabit] = useState<Habit | null>(null);
  const [historyHabit, setHistoryHabit] = useState<Habit | null>(null);
  const [detailHabit, setDetailHabit] = useState<Habit | null>(null);
  const [detailRoutine, setDetailRoutine] = useState<Routine | null>(null);
  const [deletingRoutine, setDeletingRoutine] = useState<Routine | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const habitsState = useApi<HabitList>("/habits");
  const routinesState = useApi<{ items: Routine[] }>("/routines");
  const todayState = useApi<TodayRoutine>("/routines/today");

  const habits = habitsState.data?.items ?? [];
  const routines = routinesState.data?.items ?? [];
  const today = todayState.data;

  const reloadHabits = () => habitsState.reload();
  const reloadRoutines = () => {
    routinesState.reload();
    todayState.reload();
  };

  const logHabit = async (habit: Habit, status: string) => {
    setBusy(`habit-${habit.id}`);
    try {
      await api.post(`/habits/${habit.id}/logs`, { date: selectedDate, status });
      toast.success(status === "completed" ? "Habit completed" : "Marked skipped");
      reloadHabits();
    } catch (err) {
      if (isOfflineError(err)) {
        enqueueOperation({
          method: "POST",
          path: `/habits/${habit.id}/logs`,
          body: { date: selectedDate, status },
          label: `Log habit ${habit.name}`,
        });
        toast.info("Saved offline. It will sync automatically.");
        reloadHabits();
      } else {
        toast.error(err instanceof Error ? err.message : "Could not log habit");
      }
    } finally {
      setBusy(null);
    }
  };

  const removeHabit = async () => {
    if (!deletingHabit) return;
    try {
      await api.delete(`/habits/${deletingHabit.id}`);
      toast.success("Habit deleted");
      setDeletingHabit(null);
      reloadHabits();
    } catch {
      toast.error("Could not delete habit");
    }
  };

  const removeRoutine = async () => {
    if (!deletingRoutine) return;
    try {
      await api.delete(`/routines/${deletingRoutine.id}`);
      toast.success("Routine deleted");
      setDeletingRoutine(null);
      reloadRoutines();
    } catch {
      toast.error("Could not delete routine");
    }
  };

  const toggleRoutineItem = async (id: number, completed: boolean) => {
    setBusy(`routine-${id}`);
    try {
      await api.post(`/routines/activities/${id}/toggle`, { completed });
      todayState.reload();
    } catch {
      toast.error("Could not update routine");
    } finally {
      setBusy(null);
    }
  };

  const dates = Array.from({ length: 7 }, (_, index) => addDays(todayISO(), -6 + index));
  const summary = habitsState.data?.summary;

  return (
    <div>
      <PageHeader
        title="Habits & Routines"
        subtitle="Build consistency, one day at a time"
        actions={
          <button type="button" className="btn-primary" onClick={() => (tab === "habits" ? setHabitForm("new") : setRoutineForm("new"))}>
            <Icon name="plus" size={16} /> <span className="hidden sm:inline">{tab === "habits" ? "New habit" : "New routine"}</span>
          </button>
        }
      />

      <Tabs
        items={[
          { value: "habits", label: "Habits", count: habits.length },
          { value: "routines", label: "Routines", count: routines.length },
        ]}
        value={tab}
        onChange={setTab}
        className="mb-4"
      />

      {tab === "habits" ? (
        <div>
          <div className="card mb-4 flex items-center gap-4 p-4">
            <Ring value={summary?.percent ?? 0} size={82} stroke={8} color="var(--success)">
              <span className="text-lg font-bold">{summary?.percent ?? 0}%</span>
            </Ring>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{summary?.completed_today ?? 0} of {summary?.active ?? 0} habits done today</p>
              <p className="muted mt-0.5 text-xs">Small consistent actions compound into big results.</p>
              <div className="mt-2 flex gap-1.5 overflow-x-auto no-scrollbar">
                {dates.map((date) => {
                  const day = new Date(`${date}T12:00:00`);
                  const active = date === selectedDate;
                  return (
                    <button
                      key={date}
                      type="button"
                      onClick={() => setSelectedDate(date)}
                      className={cn(
                        "flex min-w-[44px] flex-col items-center rounded-xl px-2 py-1.5 text-[10px] font-semibold transition",
                        active ? "bg-[var(--primary)] text-white" : "bg-[var(--card-soft)] text-[var(--muted)]",
                      )}
                    >
                      <span>{weekdayName(day.getDay())}</span>
                      <span className="text-sm">{day.getDate()}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {habitsState.loading && !habitsState.data ? (
            <LoadingList rows={4} />
          ) : habitsState.error && !habitsState.data ? (
            <ErrorState message={habitsState.error} onRetry={reloadHabits} />
          ) : habits.length === 0 ? (
            <EmptyState icon="habits" title="No habits yet" message="Start with one tiny habit you can do today." action={<button type="button" className="btn-primary" onClick={() => setHabitForm("new")}><Icon name="plus" size={16} /> Create a habit</button>} />
          ) : (
            <div className="grid gap-2.5 md:grid-cols-2">
              {habits.map((habit) => (
                <HabitCard
                  key={habit.id}
                  habit={habit}
                  selectedDate={selectedDate}
                  busy={busy}
                  onEdit={() => setHabitForm(habit)}
                  onDelete={() => setDeletingHabit(habit)}
                  onHistory={() => setHistoryHabit(habit)}
                  onDetail={() => setDetailHabit(habit)}
                  onLog={(status) => void logHabit(habit, status)}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">Today's timeline</p>
                <p className="muted text-xs">{today?.summary.completed ?? 0}/{today?.summary.total ?? 0} steps completed</p>
              </div>
              <Ring value={today?.summary.percent ?? 0} size={46} stroke={5}>
                <span className="text-[10px] font-bold">{today?.summary.percent ?? 0}%</span>
              </Ring>
            </div>
            {today && today.items.length > 0 ? (
              <div className="relative space-y-1 pl-4">
                <span className="absolute inset-y-1 left-[5px] w-px bg-[var(--border)]" />
                {today.items.map((item) => (
                  <div key={item.id} className="relative flex items-center gap-3 py-1">
                    <span className={cn("absolute -left-4 h-2.5 w-2.5 rounded-full border-2", item.completed ? "border-emerald-500 bg-emerald-500" : "border-[var(--border)] bg-[var(--card)]")} />
                    <span className="w-[68px] shrink-0 text-[11px] text-[var(--muted)]">{formatTime12(item.start_time)}</span>
                    <button
                      type="button"
                      disabled={busy === `routine-${item.id}`}
                      onClick={() => void toggleRoutineItem(item.id, !item.completed)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-left text-sm hover:bg-[var(--card-soft)]"
                    >
                      <span className={cn("truncate", item.completed && "line-through opacity-60")}>{item.title}</span>
                      <span className="muted text-[10px]">{item.routine_name}</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted text-sm">No routine blocks scheduled for today.</p>
            )}
          </div>

          {routinesState.loading && !routinesState.data ? (
            <LoadingList rows={3} />
          ) : routines.length === 0 ? (
            <EmptyState icon="clock" title="No routines yet" message="Create a morning or evening routine to make good days repeat automatically." action={<button type="button" className="btn-primary" onClick={() => setRoutineForm("new")}><Icon name="plus" size={16} /> Create a routine</button>} />
          ) : (
            <div className="grid gap-2.5 md:grid-cols-2">
              {routines.map((routine) => (
                <div
                  key={routine.id}
                  className={cn("card cursor-pointer p-4", !routine.is_active && "opacity-60")}
                  onClick={() => setDetailRoutine(routine)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{routine.name}</p>
                      <p className="muted text-xs">{routine.activities.length} activities · {routine.weekdays.map(weekdayName).join(", ")}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" className="icon-btn h-8 w-8" onClick={(event) => { event.stopPropagation(); setRoutineForm(routine); }} aria-label="Edit routine"><Icon name="edit" size={14} /></button>
                      <button type="button" className="icon-btn h-8 w-8 hover:text-rose-500" onClick={(event) => { event.stopPropagation(); setDeletingRoutine(routine); }} aria-label="Delete routine"><Icon name="trash" size={14} /></button>
                    </div>
                  </div>
                  <div className="mt-2 space-y-1">
                    {routine.activities.map((activity) => (
                      <div key={activity.id} className="flex items-center gap-2 rounded-lg bg-[var(--card-soft)] px-2.5 py-1.5 text-xs">
                        <span className="muted w-[64px] shrink-0">{formatTime12(activity.start_time.slice(0, 5))}</span>
                        <span className="truncate">{activity.title}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {habitForm && <HabitForm habit={habitForm} onClose={() => setHabitForm(null)} onSaved={reloadHabits} />}
      {historyHabit && (
        <HabitHistoryModal
          habit={historyHabit}
          onClose={() => setHistoryHabit(null)}
          onChanged={reloadHabits}
        />
      )}
      {routineForm && <RoutineForm routine={routineForm} onClose={() => setRoutineForm(null)} onSaved={reloadRoutines} />}
      {detailHabit && (
        <HabitDetailModal
          habit={detailHabit}
          onClose={() => setDetailHabit(null)}
          onEdit={() => { setDetailHabit(null); setHabitForm(detailHabit); }}
          onDelete={() => { setDetailHabit(null); setDeletingHabit(detailHabit); }}
          onHistory={() => { setDetailHabit(null); setHistoryHabit(detailHabit); }}
        />
      )}
      {detailRoutine && (
        <RoutineDetailModal
          routine={detailRoutine}
          onClose={() => setDetailRoutine(null)}
          onEdit={() => { setDetailRoutine(null); setRoutineForm(detailRoutine); }}
          onDelete={() => { setDetailRoutine(null); setDeletingRoutine(detailRoutine); }}
        />
      )}

      <ConfirmDialog open={Boolean(deletingHabit)} title="Delete habit?" message={`"${deletingHabit?.name ?? ""}" and its history will be removed.`} onClose={() => setDeletingHabit(null)} onConfirm={() => void removeHabit()} />
      <ConfirmDialog open={Boolean(deletingRoutine)} title="Delete routine?" message={`"${deletingRoutine?.name ?? ""}" will be removed.`} onClose={() => setDeletingRoutine(null)} onConfirm={() => void removeRoutine()} />
    </div>
  );
}
