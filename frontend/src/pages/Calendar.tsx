import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import {
  EmptyState,
  ErrorState,
  Field,
  LoadingList,
  Modal,
  PageHeader,
  Spinner,
  Tabs,
  Toggle,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { api, buildQuery } from "../lib/api";
import type { CalendarItem, Reminder } from "../lib/types";
import { useApi } from "../lib/useApi";
import { cn, formatDate, formatTime12, monthGrid, monthLabel, todayISO, weekdayName } from "../lib/utils";

const EVENT_CATEGORIES = ["Personal", "Exam", "Career", "Study", "Habit", "Task", "Reminder", "Other"];

const sourceStyle: Record<string, string> = {
  task: "task",
  exam: "exam",
  interview: "career",
  study: "book",
  reminder: "bell",
  event: "calendar",
};

const sourceTone: Record<string, string> = {
  task: "bg-indigo-500",
  exam: "bg-violet-500",
  interview: "bg-sky-500",
  study: "bg-emerald-500",
  reminder: "bg-amber-500",
  event: "bg-rose-500",
};

function EventForm({ date, onClose, onSaved }: { date: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Personal");
  const [start, setStart] = useState(`${date}T09:00`);
  const [end, setEnd] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [recurrence, setRecurrence] = useState("none");
  const [reminder, setReminder] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/calendar/events", {
        title: title.trim(),
        description,
        category,
        start_at: allDay ? `${start.slice(0, 10)}T00:00` : start,
        end_at: end || null,
        all_day: allDay,
        recurrence,
        reminder_at: reminder || null,
      });
      toast.success("Event added");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add event");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="New event" footer={
      <>
        <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="event-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} Add event</button>
      </>
    }>
      <form id="event-form" onSubmit={submit} className="space-y-3">
        <Field label="Title">
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} required autoFocus />
        </Field>
        <Field label="Description">
          <textarea className="input min-h-[60px]" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
              {EVENT_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Recurrence">
            <select className="input" value={recurrence} onChange={(event) => setRecurrence(event.target.value)}>
              <option value="none">One-time</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </Field>
        </div>
        <Toggle checked={allDay} onChange={setAllDay} label="All day" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts">
            <input type={allDay ? "date" : "datetime-local"} className="input" value={allDay ? start.slice(0, 10) : start} onChange={(event) => setStart(event.target.value)} required />
          </Field>
          <Field label="Ends">
            <input type={allDay ? "date" : "datetime-local"} className="input" value={end} onChange={(event) => setEnd(event.target.value)} />
          </Field>
        </div>
        <Field label="Reminder">
          <input type="datetime-local" className="input" value={reminder} onChange={(event) => setReminder(event.target.value)} />
        </Field>
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

function ReminderForm({ date, onClose, onSaved }: { date: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [remindAt, setRemindAt] = useState(`${date}T09:00`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.post("/calendar/reminders", { title: title.trim(), remind_at: remindAt });
      toast.success("Reminder set");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add reminder");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="New reminder" footer={
      <>
        <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" form="reminder-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} Set reminder</button>
      </>
    }>
      <form id="reminder-form" onSubmit={submit} className="space-y-3">
        <Field label="What should we remind you about?">
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} required autoFocus />
        </Field>
        <Field label="When">
          <input type="datetime-local" className="input" value={remindAt} onChange={(event) => setRemindAt(event.target.value)} required />
        </Field>
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

export function CalendarPage() {
  const toast = useToast();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selected, setSelected] = useState(todayISO());
  const [detailTab, setDetailTab] = useState<"day" | "reminders">("day");
  const [eventOpen, setEventOpen] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);

  const cells = useMemo(() => monthGrid(year, month), [year, month]);
  const rangeStart = cells[0]?.date || todayISO();
  const rangeEnd = cells[cells.length - 1]?.date || todayISO();

  const calendarState = useApi<{ items: CalendarItem[] }>(
    `/calendar${buildQuery({ start: rangeStart, end: rangeEnd })}`,
  );
  const remindersState = useApi<{ items: Reminder[] }>("/calendar/reminders");

  const events = calendarState.data?.items ?? [];
  const byDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const event of events) {
      const list = map.get(event.date) || [];
      list.push(event);
      map.set(event.date, list);
    }
    return map;
  }, [events]);
  const dayItems = byDate.get(selected) ?? [];

  const reload = () => {
    calendarState.reload();
    remindersState.reload();
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setYear(next.getFullYear());
    setMonth(next.getMonth());
    setSelected(`${next.getFullYear()}-${`${next.getMonth() + 1}`.padStart(2, "0")}-01`);
  };

  const goToday = () => {
    const date = new Date();
    setYear(date.getFullYear());
    setMonth(date.getMonth());
    setSelected(todayISO());
  };

  const deleteItem = async (item: CalendarItem) => {
    if (item.source !== "event" && item.source !== "reminder") return;
    if (!window.confirm(`Delete "${item.title}"?`)) return;
    try {
      if (item.source === "event") await api.delete(`/calendar/events/${item.id}`);
      else await api.delete(`/calendar/reminders/${item.id}`);
      toast.success("Deleted");
      reload();
    } catch {
      toast.error("Could not delete");
    }
  };

  const completeReminder = async (reminder: Reminder) => {
    setBusy(reminder.id);
    try {
      await api.post(`/calendar/reminders/${reminder.id}/done`);
      toast.success("Reminder completed");
      reload();
    } catch {
      toast.error("Could not complete reminder");
    } finally {
      setBusy(null);
    }
  };

  const snoozeReminder = async (reminder: Reminder, minutes: number) => {
    setBusy(reminder.id);
    try {
      await api.post("/calendar/reminders/snooze", { source: "reminder", id: reminder.id, minutes });
      toast.info(`Snoozed for ${minutes} minutes`);
      remindersState.reload();
    } catch {
      toast.error("Could not snooze reminder");
    } finally {
      setBusy(null);
    }
  };

  const itemLink = (item: CalendarItem): string | null => {
    if (item.source === "task") return "/tasks";
    if (item.source === "exam") return `/exams/${item.id}`;
    if (item.source === "interview" || item.source === "study") return "/career";
    return null;
  };

  return (
    <div>
      <PageHeader
        title="Calendar"
        subtitle="Everything happening in your life"
        actions={
          <>
            <button type="button" className="btn-secondary" onClick={() => setReminderOpen(true)}>
              <Icon name="bell" size={16} /> <span className="hidden sm:inline">Reminder</span>
            </button>
            <button type="button" className="btn-primary" onClick={() => setEventOpen(true)}>
              <Icon name="plus" size={16} /> <span className="hidden sm:inline">Event</span>
            </button>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="card p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button type="button" className="icon-btn h-8 w-8" onClick={() => shiftMonth(-1)} aria-label="Previous month"><Icon name="chevron-left" size={17} /></button>
              <p className="min-w-[130px] text-center text-sm font-bold">{monthLabel(`${year}-${`${month + 1}`.padStart(2, "0")}`)}</p>
              <button type="button" className="icon-btn h-8 w-8" onClick={() => shiftMonth(1)} aria-label="Next month"><Icon name="chevron-right" size={17} /></button>
            </div>
            <button type="button" className="btn-ghost px-2 py-1 text-xs" onClick={goToday}>Today</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => (
              <span key={day} className="muted pb-1 text-[10px] font-semibold uppercase">{weekdayName(day)}</span>
            ))}
            {cells.map((cell) => {
              const items = byDate.get(cell.date) ?? [];
              const isSelected = cell.date === selected;
              const isToday = cell.date === todayISO();
              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => setSelected(cell.date)}
                  className={cn(
                    "relative flex aspect-square flex-col items-center justify-start rounded-xl px-0.5 py-1 text-xs transition sm:aspect-auto sm:min-h-[62px]",
                    !cell.inMonth && "opacity-35",
                    isSelected
                      ? "bg-[var(--primary)] text-white"
                      : "hover:bg-[var(--card-soft)]",
                  )}
                >
                  <span className={cn("flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold", isToday && !isSelected && "bg-[var(--primary-soft)] text-[var(--primary)]")}>
                    {Number(cell.date.slice(8, 10))}
                  </span>
                  <span className="mt-0.5 hidden w-full flex-col gap-0.5 sm:flex">
                    {items.slice(0, 2).map((item) => (
                      <span key={item.key ?? `${item.source}-${item.id}`} className={cn("flex items-center gap-1 truncate rounded px-1 text-[9px] leading-tight", isSelected ? "bg-white/15" : "bg-[var(--card-soft)]")}>
                        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", sourceTone[item.source] || "bg-slate-400")} />
                        <span className="truncate">{item.title}</span>
                      </span>
                    ))}
                    {items.length > 2 && <span className={cn("text-[9px]", isSelected ? "text-white/70" : "muted")}>+{items.length - 2} more</span>}
                  </span>
                  {items.length > 0 && (
                    <span className="absolute bottom-1 flex gap-0.5 sm:hidden">
                      {items.slice(0, 3).map((item) => <span key={item.key ?? `${item.source}-${item.id}-dot`} className={cn("h-1 w-1 rounded-full", isSelected ? "bg-white" : sourceTone[item.source] || "bg-slate-400")} />)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="muted mt-3 flex flex-wrap gap-2.5 text-[10px]">
            {Object.entries(sourceTone).map(([source, tone]) => (
              <span key={source} className="flex items-center gap-1 capitalize"><span className={cn("h-2 w-2 rounded-full", tone)} />{source}</span>
            ))}
          </div>
        </div>

        <div className="card p-4">
          <Tabs
            items={[
              { value: "day", label: "Selected day", count: dayItems.length },
              { value: "reminders", label: "Reminders", count: remindersState.data?.items.length ?? 0 },
            ]}
            value={detailTab}
            onChange={setDetailTab}
            className="mb-3"
          />
          {detailTab === "day" ? (
            <>
              <p className="mb-2 text-sm font-bold">{formatDate(selected, { weekday: "long", month: "long", day: "numeric" })}</p>
              {calendarState.loading && !calendarState.data ? (
                <LoadingList rows={3} />
              ) : calendarState.error && !calendarState.data ? (
                <ErrorState message={calendarState.error} onRetry={calendarState.reload} />
              ) : dayItems.length === 0 ? (
                <EmptyState icon="calendar" title="Nothing scheduled" message="A free day. Add an event or reminder." action={<button type="button" className="btn-primary" onClick={() => setEventOpen(true)}><Icon name="plus" size={15} /> Add event</button>} />
              ) : (
                <div className="space-y-1.5">
                  {dayItems.map((item) => (
                    <div key={item.key ?? `${item.source}-${item.id}`} className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] p-2.5">
                      <span className={cn("mt-1 h-2.5 w-2.5 shrink-0 rounded-full", sourceTone[item.source] || "bg-slate-400")} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <p className="muted text-[11px] capitalize">
                          {item.source}
                          {item.all_day ? " · All day" : item.start ? ` · ${formatTime12(String(item.start).slice(11, 16))}` : ""}
                          {item.status ? ` · ${item.status}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        {itemLink(item) && (
                          <Link to={itemLink(item)!} className="icon-btn h-7 w-7" aria-label="Open"><Icon name="chevron-right" size={14} /></Link>
                        )}
                        {(item.source === "event" || item.source === "reminder") && (
                          <button type="button" className="icon-btn h-7 w-7 hover:text-rose-500" onClick={() => void deleteItem(item)} aria-label="Delete"><Icon name="trash" size={13} /></button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-1.5">
              {remindersState.loading && !remindersState.data ? (
                <LoadingList rows={3} />
              ) : (remindersState.data?.items.length ?? 0) === 0 ? (
                <EmptyState icon="bell" title="No reminders" message="LifeOS can nudge you before things slip." action={<button type="button" className="btn-primary" onClick={() => setReminderOpen(true)}><Icon name="bell" size={15} /> Set reminder</button>} />
              ) : (
                remindersState.data?.items.map((reminder) => (
                  <div key={reminder.id} className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] p-2.5">
                    <Icon name="bell" size={15} className="mt-0.5 shrink-0 text-amber-500" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{reminder.title}</p>
                      <p className="muted text-[11px]">{formatDate(reminder.remind_at)} · {formatTime12(reminder.remind_at.slice(11, 16))}</p>
                    </div>
                    <button type="button" className="rounded-lg border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted)] hover:text-[var(--primary)]" disabled={busy === reminder.id} onClick={() => void snoozeReminder(reminder, 10)} title="Snooze 10 minutes">
                      +10m
                    </button>
                    <button type="button" className="rounded-lg border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--muted)] hover:text-[var(--primary)]" disabled={busy === reminder.id} onClick={() => void snoozeReminder(reminder, 60)} title="Snooze 1 hour">
                      +1h
                    </button>
                    <button type="button" className="icon-btn h-7 w-7" disabled={busy === reminder.id} onClick={() => void completeReminder(reminder)} aria-label="Complete reminder">
                      <Icon name="check" size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn h-7 w-7 hover:text-rose-500"
                      aria-label="Delete reminder"
                      onClick={async () => {
                        if (!window.confirm(`Delete reminder "${reminder.title}"?`)) return;
                        await api.delete(`/calendar/reminders/${reminder.id}`);
                        reload();
                      }}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {eventOpen && <EventForm date={selected} onClose={() => setEventOpen(false)} onSaved={reload} />}
      {reminderOpen && <ReminderForm date={selected} onClose={() => setReminderOpen(false)} onSaved={reload} />}
    </div>
  );
}
