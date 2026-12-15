import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Icon } from "../components/Icon";
import {
  Badge,
  ConfirmDialog,
  DetailRow,
  EmptyState,
  ErrorState,
  Field,
  LoadingList,
  Modal,
  PageHeader,
  Spinner,
  Tabs,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { api, buildQuery, isOfflineError } from "../lib/api";
import { enqueueOperation } from "../lib/offline";
import type { Task, TaskList } from "../lib/types";
import { useApi } from "../lib/useApi";
import {
  cn,
  formatDateTime,
  formatShortDate,
  isPast,
  minutesToHm,
  nextRecurrence,
  priorityClass,
  statusClass,
  todayISO,
} from "../lib/utils";

const CATEGORIES = ["Personal", "Work", "Government Exams", "IT Career", "Learning", "Health", "Fitness", "Finance", "Family", "Other"];
const PRIORITIES = ["Critical", "High", "Medium", "Low"];
const STATUSES = ["Not Started", "In Progress", "Completed", "Cancelled", "Deferred"];
const RECURRENCES = [
  { value: "none", label: "One-time" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

type View = "today" | "upcoming" | "overdue" | "completed" | "all";

const views: { value: View; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "overdue", label: "Overdue" },
  { value: "completed", label: "Done" },
  { value: "all", label: "All" },
];

interface SubtaskDraft {
  id?: number;
  title: string;
  is_done: boolean;
}

function toInputDateTime(value?: string | null): string {
  if (!value) return "";
  return value.slice(0, 16);
}

function TaskForm({
  task,
  onClose,
  onSaved,
}: {
  task: Task | "new";
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNew = task === "new";
  const toast = useToast();
  const [title, setTitle] = useState(isNew ? "" : task.title);
  const [description, setDescription] = useState(isNew ? "" : task.description);
  const [category, setCategory] = useState(isNew ? "Personal" : task.category);
  const [priority, setPriority] = useState(isNew ? "Medium" : task.priority);
  const [status, setStatus] = useState(isNew ? "Not Started" : task.status);
  const [dueDate, setDueDate] = useState(isNew ? todayISO() : (task.due_date || ""));
  const [estimated, setEstimated] = useState(isNew ? "" : String(task.estimated_minutes || ""));
  const [recurrence, setRecurrence] = useState(isNew ? "none" : task.recurrence);
  const [reminder, setReminder] = useState(isNew ? "" : toInputDateTime(task.reminder_at));
  const [tags, setTags] = useState(isNew ? "" : task.tags.join(", "));
  const [notes, setNotes] = useState(isNew ? "" : task.notes);
  const [subtasks, setSubtasks] = useState<SubtaskDraft[]>(
    isNew ? [] : task.subtasks.map((sub) => ({ id: sub.id, title: sub.title, is_done: sub.is_done })),
  );
  const [newSubtask, setNewSubtask] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const originalSubtasks = isNew ? [] : task.subtasks;

  const addSubtask = () => {
    const value = newSubtask.trim();
    if (!value) return;
    setSubtasks((current) => [...current, { title: value, is_done: false }]);
    setNewSubtask("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setError("Give your task a title.");
      return;
    }
    setBusy(true);
    setError("");
    const payload: Record<string, unknown> = {
      title: title.trim(),
      description,
      category,
      priority,
      status,
      due_date: dueDate || null,
      estimated_minutes: Number(estimated) || 0,
      recurrence,
      reminder_at: reminder || null,
      tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      notes,
    };
    try {
      if (isNew) {
        await api.post<Task>("/tasks", {
          ...payload,
          subtasks: subtasks.map((sub) => ({ title: sub.title, is_done: sub.is_done })),
        });
      } else {
        await api.patch(`/tasks/${task.id}`, payload);
        const keptIds = new Set(subtasks.filter((sub) => sub.id).map((sub) => sub.id));
        for (const original of originalSubtasks) {
          if (!keptIds.has(original.id)) {
            await api.delete(`/tasks/subtasks/${original.id}`);
          }
        }
        for (const original of originalSubtasks) {
          const draft = subtasks.find((sub) => sub.id === original.id);
          if (draft && (draft.title !== original.title || draft.is_done !== original.is_done)) {
            await api.patch(`/tasks/subtasks/${original.id}`, {
              title: draft.title,
              is_done: draft.is_done,
            });
          }
        }
        for (const draft of subtasks.filter((sub) => !sub.id)) {
          await api.post(`/tasks/${task.id}/subtasks`, { title: draft.title, is_done: draft.is_done });
        }
      }
      toast.success(isNew ? "Task created" : "Task updated");
      onSaved();
      onClose();
    } catch (err) {
      if (isOfflineError(err)) {
        enqueueOperation({
          method: isNew ? "POST" : "PATCH",
          path: isNew ? "/tasks" : `/tasks/${task.id}`,
          body: isNew ? payload : payload,
          label: isNew ? "Create task" : "Update task",
        });
        toast.info("Saved offline. It will sync when you reconnect.");
        onSaved();
        onClose();
      } else {
        setError(err instanceof Error ? err.message : "Could not save task");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={isNew ? "New task" : "Edit task"}
      subtitle={isNew ? "Capture it now, finish it later." : "Keep the details accurate."}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="task-form" className="btn-primary" disabled={busy}>
            {busy && <Spinner size={15} />}
            {isNew ? "Create task" : "Save changes"}
          </button>
        </>
      }
    >
      <form id="task-form" onSubmit={submit} className="space-y-3">
        <Field label="Title">
          <input
            className="input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="What needs to get done?"
            autoFocus
            required
          />
        </Field>
        <Field label="Description">
          <textarea
            className="input min-h-[70px] resize-y"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Optional context or steps"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Priority">
            <select className="input" value={priority} onChange={(event) => setPriority(event.target.value)}>
              {PRIORITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
              {STATUSES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Due date">
            <input type="date" className="input" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </Field>
          <Field label="Estimated minutes">
            <input
              type="number"
              min={0}
              className="input"
              value={estimated}
              onChange={(event) => setEstimated(event.target.value)}
              placeholder="30"
            />
          </Field>
          <Field label="Recurrence">
            <select className="input" value={recurrence} onChange={(event) => setRecurrence(event.target.value)}>
              {RECURRENCES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Reminder" hint="Leave empty if you don't need a nudge.">
          <input
            type="datetime-local"
            className="input"
            value={reminder}
            onChange={(event) => setReminder(event.target.value)}
          />
        </Field>
        <Field label="Tags" hint="Comma separated, for example: revision, morning">
          <input className="input" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="revision, morning" />
        </Field>

        <div>
          <span className="label">Subtasks</span>
          <div className="space-y-1.5">
            {subtasks.map((sub, index) => (
              <div key={sub.id ?? `new-${index}`} className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-2.5 py-1.5">
                <input
                  type="checkbox"
                  checked={sub.is_done}
                  onChange={(event) =>
                    setSubtasks((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, is_done: event.target.checked } : item,
                      ),
                    )
                  }
                  className="h-4 w-4 accent-indigo-600"
                />
                <input
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  value={sub.title}
                  onChange={(event) =>
                    setSubtasks((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, title: event.target.value } : item,
                      ),
                    )
                  }
                />
                <button
                  type="button"
                  className="text-[var(--muted)] hover:text-rose-500"
                  onClick={() => setSubtasks((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                  aria-label="Remove subtask"
                >
                  <Icon name="x" size={15} />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              className="input"
              value={newSubtask}
              onChange={(event) => setNewSubtask(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addSubtask();
                }
              }}
              placeholder="Add a subtask"
            />
            <button type="button" className="btn-secondary shrink-0" onClick={addSubtask}>
              <Icon name="plus" size={15} /> Add
            </button>
          </div>
        </div>

        <Field label="Notes">
          <textarea className="input min-h-[70px] resize-y" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>

        {error && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function TaskDetailModal({
  task,
  onClose,
  onEdit,
  onDelete,
  onToggleComplete,
}: {
  task: Task;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleComplete: () => void;
}) {
  const done = task.status === "Completed";
  return (
    <Modal
      open
      onClose={onClose}
      title={task.title}
      subtitle={task.description || "No description."}
      wide
      footer={
        <>
          <button type="button" className="btn-ghost text-rose-500" onClick={onDelete}>
            <Icon name="trash" size={14} /> Delete
          </button>
          <button type="button" className="btn-secondary" onClick={onToggleComplete}>
            <Icon name="check" size={14} /> {done ? "Reopen" : "Mark complete"}
          </button>
          <button type="button" className="btn-primary" onClick={onEdit}>
            <Icon name="edit" size={14} /> Edit
          </button>
        </>
      }
    >
      {task.description && (
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{task.description}</p>
      )}
      <div className="mt-2">
        <DetailRow label="Status">{task.status}</DetailRow>
        <DetailRow label="Priority">{task.priority}</DetailRow>
        <DetailRow label="Category">{task.category}</DetailRow>
        <DetailRow label="Due date">{task.due_date ? formatShortDate(task.due_date) : "—"}</DetailRow>
        <DetailRow label="Starts">{task.start_at ? formatDateTime(task.start_at) : "—"}</DetailRow>
        <DetailRow label="Ends">{task.end_at ? formatDateTime(task.end_at) : "—"}</DetailRow>
        <DetailRow label="Reminder">{task.reminder_at ? formatDateTime(task.reminder_at) : "Not set"}</DetailRow>
        <DetailRow label="Recurrence">{task.recurrence === "none" ? "One-time" : nextRecurrence(task.recurrence)}</DetailRow>
        <DetailRow label="Estimate">{task.estimated_minutes ? minutesToHm(task.estimated_minutes) : "—"}</DetailRow>
        <DetailRow label="Actual">{task.actual_minutes ? minutesToHm(task.actual_minutes) : "—"}</DetailRow>
        <DetailRow label="Completed">
          {task.completed_at ? formatDateTime(task.completed_at) : "—"}
        </DetailRow>
        {task.tags.length > 0 && (
          <DetailRow label="Tags">{task.tags.map((tag) => `#${tag}`).join(" ")}</DetailRow>
        )}
      </div>
      {task.notes && (
        <div className="mt-3 rounded-xl bg-[var(--card-soft)] p-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Notes</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{task.notes}</p>
        </div>
      )}
      {task.subtasks.length > 0 && (
        <div className="mt-3">
          <p className="muted mb-1.5 text-[11px] font-bold uppercase tracking-wide">
            Subtasks ({task.subtasks.filter((sub) => sub.is_done).length}/{task.subtasks.length})
          </p>
          <ul className="space-y-1">
            {task.subtasks.map((sub) => (
              <li key={sub.id} className="flex items-center gap-2 text-sm">
                <Icon
                  name={sub.is_done ? "check-circle" : "circle"}
                  size={15}
                  className={sub.is_done ? "text-emerald-500" : "text-[var(--muted)]"}
                />
                <span className={sub.is_done ? "line-through opacity-60" : ""}>{sub.title}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

export function TasksPage() {
  const toast = useToast();
  const [view, setView] = useState<View>("today");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [editing, setEditing] = useState<Task | "new" | null>(null);
const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const path = useMemo(
    () =>
      `/tasks${buildQuery({
        view,
        search: debounced,
        category,
        priority,
        status: statusFilter,
        page_size: 200,
      })}`,
    [view, debounced, category, priority, statusFilter],
  );

  const { data, loading, error, reload } = useApi<TaskList>(path);
  const tasks = data?.items ?? [];
  const filtersActive = Boolean(category || priority || statusFilter);

  const toggleComplete = async (task: Task) => {
    const completed = task.status === "Completed";
    setBusy(`task-${task.id}`);
    try {
      if (completed) await api.post(`/tasks/${task.id}/reopen`);
      else await api.post(`/tasks/${task.id}/complete`);
      toast.success(completed ? "Task reopened" : "Task completed");
      reload();
    } catch (err) {
      if (isOfflineError(err)) {
        enqueueOperation({
          method: "POST",
          path: completed ? `/tasks/${task.id}/reopen` : `/tasks/${task.id}/complete`,
          body: {},
          label: completed ? "Reopen task" : "Complete task",
        });
        toast.info("Saved offline. It will sync automatically.");
      } else {
        toast.error(err instanceof Error ? err.message : "Could not update task");
      }
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    setBusy(`delete-${deleting.id}`);
    try {
      await api.delete(`/tasks/${deleting.id}`);
      toast.success("Task deleted");
      setDeleting(null);
      reload();
    } catch (err) {
      if (isOfflineError(err)) {
        enqueueOperation({ method: "DELETE", path: `/tasks/${deleting.id}`, body: {}, label: "Delete task" });
        toast.info("Deletion queued until you reconnect.");
        setDeleting(null);
      } else {
        toast.error(err instanceof Error ? err.message : "Could not delete task");
      }
    } finally {
      setBusy(null);
    }
  };

  const bulk = async (action: string) => {
    if (!selected.size) return;
    setBusy("bulk");
    try {
      await api.post("/tasks/bulk", { ids: [...selected], action });
      toast.success(`Bulk ${action} applied`);
      setSelected(new Set());
      setSelectMode(false);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBusy(null);
    }
  };

  const toggleSelect = (id: number) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div>
      <PageHeader
        title="Tasks"
        subtitle={`${data?.total ?? 0} task(s) in this view`}
        actions={
          <>
            <button
              type="button"
              className={cn("icon-btn", selectMode && "border-[var(--primary)] text-[var(--primary)]")}
              onClick={() => {
                setSelectMode((value) => !value);
                setSelected(new Set());
              }}
              title="Select tasks"
            >
              <Icon name="check-circle" size={18} />
            </button>
            <button type="button" className="btn-primary" onClick={() => setEditing("new")}>
              <Icon name="plus" size={16} /> <span className="hidden sm:inline">New task</span>
            </button>
          </>
        }
      />

      <div className="mb-3 flex gap-2">
        <div className="relative flex-1">
          <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input
            className="input pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tasks..."
          />
        </div>
        <button
          type="button"
          className={cn("btn-secondary relative shrink-0 px-3", filtersActive && "border-[var(--primary)] text-[var(--primary)]")}
          onClick={() => setFilterOpen(true)}
        >
          <Icon name="filter" size={16} />
          <span className="hidden sm:inline">Filters</span>
          {filtersActive && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[var(--primary)]" />}
        </button>
      </div>

      <Tabs items={views} value={view} onChange={setView} className="mb-4" />

      {loading && !data ? (
        <LoadingList rows={6} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon="tasks"
          title="No tasks here"
          message={view === "today" ? "A clear day. Add a task or enjoy the breathing room." : "Try a different view or clear your filters."}
          action={
            <button type="button" className="btn-primary" onClick={() => setEditing("new")}>
              <Icon name="plus" size={16} /> Add a task
            </button>
          }
        />
      ) : (
        <div className="space-y-2">
          {tasks.map((task) => {
            const done = task.status === "Completed";
            const overdue = !done && task.due_date ? task.due_date < todayISO() : false;
            const subDone = task.subtasks.filter((sub) => sub.is_done).length;
            return (
              <div
                key={task.id}
                className={cn("list-row cursor-pointer", done && "opacity-70")}
                onClick={() => setDetailTask(task)}
              >
                {selectMode && (
                  <input
                    type="checkbox"
                    checked={selected.has(task.id)}
                    onChange={(event) => {
                      event.stopPropagation();
                      toggleSelect(task.id);
                    }}
                    onClick={(event) => event.stopPropagation()}
                    className="h-4 w-4 accent-indigo-600"
                  />
                )}
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    void toggleComplete(task);
                  }}
                  disabled={busy === `task-${task.id}`}
                  aria-label={done ? `Reopen ${task.title}` : `Complete ${task.title}`}
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition",
                    done
                      ? "border-emerald-500 bg-emerald-500 text-white"
                      : "border-[var(--border)] text-transparent hover:border-emerald-400",
                  )}
                >
                  {busy === `task-${task.id}` ? (
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  ) : (
                    <Icon name="check" size={14} strokeWidth={3} />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className={cn("truncate text-sm font-medium", done && "line-through opacity-70")}>{task.title}</p>
                    {task.recurrence !== "none" && <Icon name="refresh" size={13} className="shrink-0 text-[var(--muted)]" />}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className={cn("rounded-full px-2 py-0.5 font-semibold", priorityClass(task.priority))}>{task.priority}</span>
                    {task.due_date && (
                      <span className={cn("muted", overdue && "font-semibold text-rose-500")}>
                        {overdue ? "Overdue · " : ""}{formatShortDate(task.due_date)}
                      </span>
                    )}
                    {task.estimated_minutes > 0 && <span className="muted">{minutesToHm(task.estimated_minutes)}</span>}
                    {task.subtasks.length > 0 && <span className="muted">{subDone}/{task.subtasks.length} subtasks</span>}
                    {task.recurrence !== "none" && <span className="muted">{nextRecurrence(task.recurrence)}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span className={cn("hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline", statusClass(task.status))}>
                    {task.status}
                  </span>
                  <button
                    type="button"
                    className="icon-btn h-8 w-8 hover:text-rose-500"
                    onClick={(event) => {
                      event.stopPropagation();
                      setDeleting(task);
                    }}
                    title="Delete task"
                    aria-label="Delete task"
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectMode && selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-[68px] z-30 px-4 lg:bottom-6 lg:pl-[276px]">
          <div className="mx-auto flex max-w-2xl items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-soft">
            <span className="pl-2 text-xs font-semibold">{selected.size} selected</span>
            <div className="ml-auto flex gap-1.5">
              <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs" disabled={busy === "bulk"} onClick={() => void bulk("complete")}>
                <Icon name="check" size={14} /> Done
              </button>
              <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs text-rose-500" disabled={busy === "bulk"} onClick={() => void bulk("delete")}>
                <Icon name="trash" size={14} /> Delete
              </button>
              <button type="button" className="btn-ghost px-2 py-1.5 text-xs" onClick={() => setSelected(new Set())}>
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <TaskForm
          task={editing}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}

      {detailTask && (
        <TaskDetailModal
          task={detailTask}
          onClose={() => setDetailTask(null)}
          onEdit={() => { setDetailTask(null); setEditing(detailTask); }}
          onDelete={() => { setDetailTask(null); setDeleting(detailTask); }}
          onToggleComplete={() => { setDetailTask(null); void toggleComplete(detailTask); }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete task?"
        message={`"${deleting?.title ?? ""}" will be permanently removed. This cannot be undone.`}
        loading={busy?.startsWith("delete-") ?? false}
        onClose={() => setDeleting(null)}
        onConfirm={() => void remove()}
      />

      <Modal open={filterOpen} onClose={() => setFilterOpen(false)} title="Filter tasks">
        <div className="space-y-3">
          <Field label="Category">
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Priority">
            <select className="input" value={priority} onChange={(event) => setPriority(event.target.value)}>
              <option value="">All priorities</option>
              {PRIORITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <div className="flex justify-between gap-2 pt-1">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setCategory("");
                setPriority("");
                setStatusFilter("");
              }}
            >
              Clear all
            </button>
            <button type="button" className="btn-primary" onClick={() => setFilterOpen(false)}>
              Apply
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
