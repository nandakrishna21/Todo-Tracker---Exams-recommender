import { useMemo, useState, type FormEvent } from "react";
import { Icon } from "../components/Icon";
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
  StatCard,
  Tabs,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { api, buildQuery } from "../lib/api";
import type { Goal } from "../lib/types";
import { useApi } from "../lib/useApi";
import { cn, formatShortDate, statusClass, todayISO } from "../lib/utils";

const GOAL_CATEGORIES = ["Career", "Government Exams", "Technical Skills", "Health", "Fitness", "Finance", "Personal Development", "Learning"];
const GOAL_STATUSES = ["Active", "Completed", "Paused", "Abandoned"];

function GoalForm({ goal, onClose, onSaved }: { goal: Goal | "new"; onClose: () => void; onSaved: () => void }) {
  const isNew = goal === "new";
  const toast = useToast();
  const [title, setTitle] = useState(isNew ? "" : goal.title);
  const [description, setDescription] = useState(isNew ? "" : goal.description);
  const [category, setCategory] = useState(isNew ? "Personal Development" : goal.category);
  const [startDate, setStartDate] = useState(isNew ? todayISO() : goal.start_date || "");
  const [targetDate, setTargetDate] = useState(isNew ? "" : goal.target_date || "");
  const [status, setStatus] = useState(isNew ? "Active" : goal.status);
  const [progress, setProgress] = useState(isNew ? 0 : goal.progress_percentage);
  const [notes, setNotes] = useState(isNew ? "" : goal.notes);
  const [milestones, setMilestones] = useState<{ title: string; target_date: string }[]>([]);
  const [milestoneDraft, setMilestoneDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const addMilestone = () => {
    if (!milestoneDraft.trim()) return;
    setMilestones((current) => [...current, { title: milestoneDraft.trim(), target_date: "" }]);
    setMilestoneDraft("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const base = {
      title: title.trim(),
      description,
      category,
      start_date: startDate || null,
      target_date: targetDate || null,
      status,
      notes,
    };
    try {
      if (isNew) {
        await api.post("/goals", {
          ...base,
          progress_percentage: progress,
          milestones: milestones.map((item, index) => ({
            title: item.title,
            target_date: item.target_date || null,
            sort_order: index,
          })),
        });
      } else {
        await api.patch(`/goals/${goal.id}`, base);
      }
      toast.success(isNew ? "Goal created" : "Goal updated");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save goal");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} wide title={isNew ? "New goal" : "Edit goal"}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="goal-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} {isNew ? "Create goal" : "Save"}</button>
        </>
      }
    >
      <form id="goal-form" onSubmit={submit} className="space-y-3">
        <Field label="Goal">
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Land a frontend role at a product company" required autoFocus />
        </Field>
        <Field label="Why it matters">
          <textarea className="input min-h-[60px]" value={description} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
              {GOAL_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Status">
            <select className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
              {GOAL_STATUSES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Start date">
            <input type="date" className="input" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
          </Field>
          <Field label="Target date">
            <input type="date" className="input" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} />
          </Field>
        </div>
        {isNew && (
          <>
            <Field label={`Manual progress — ${progress}%`} hint="Milestones override this once added.">
              <input type="range" min={0} max={100} value={progress} onChange={(event) => setProgress(Number(event.target.value))} className="w-full accent-indigo-600" />
            </Field>
            <div>
              <span className="label">Milestones</span>
              <div className="space-y-1.5">
                {milestones.map((milestone, index) => (
                  <div key={index} className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-sm">
                    <span className="min-w-0 flex-1 truncate">{milestone.title}</span>
                    <button type="button" className="text-[var(--muted)] hover:text-rose-500" onClick={() => setMilestones((current) => current.filter((_, i) => i !== index))} aria-label="Remove milestone">
                      <Icon name="x" size={15} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input className="input" value={milestoneDraft} onChange={(event) => setMilestoneDraft(event.target.value)} placeholder="Add a milestone" onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addMilestone(); } }} />
                <button type="button" className="btn-secondary shrink-0" onClick={addMilestone}><Icon name="plus" size={15} /> Add</button>
              </div>
            </div>
          </>
        )}
        <Field label="Notes">
          <textarea className="input min-h-[60px]" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

function GoalDetailModal({
  goal,
  onClose,
  onEdit,
  onDelete,
}: {
  goal: Goal;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={goal.title}
      subtitle={goal.description || "No description yet."}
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
      <div className="mb-3 flex items-center gap-3">
        <Ring value={goal.progress_percentage} size={64} stroke={7}>
          <span className="text-xs font-bold">{goal.progress_percentage}%</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <ProgressBar value={goal.progress_percentage} />
          <p className="muted mt-1 text-[11px]">
            {goal.milestones.filter((m) => m.is_done).length}/{goal.milestones.length} milestones done
          </p>
        </div>
      </div>
      <div>
        <DetailRow label="Category">{goal.category}</DetailRow>
        <DetailRow label="Status">{goal.status}</DetailRow>
        <DetailRow label="Started">{goal.start_date ? formatShortDate(goal.start_date) : "—"}</DetailRow>
        <DetailRow label="Target date">{goal.target_date ? formatShortDate(goal.target_date) : "Not set"}</DetailRow>
      </div>
      {goal.description && (
        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{goal.description}</p>
      )}
      {goal.notes && (
        <div className="mt-3 rounded-xl bg-[var(--card-soft)] p-3">
          <p className="muted mb-1 text-[11px] font-bold uppercase tracking-wide">Notes</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{goal.notes}</p>
        </div>
      )}
      {goal.milestones.length > 0 && (
        <div className="mt-3">
          <p className="muted mb-1.5 text-[11px] font-bold uppercase tracking-wide">Milestones</p>
          <ul className="space-y-1">
            {goal.milestones.map((milestone) => (
              <li key={milestone.id} className="flex items-center gap-2 text-sm">
                <Icon
                  name={milestone.is_done ? "check-circle" : "circle"}
                  size={15}
                  className={milestone.is_done ? "text-emerald-500" : "text-[var(--muted)]"}
                />
                <span className={cn("min-w-0 flex-1", milestone.is_done && "line-through opacity-60")}>{milestone.title}</span>
                {milestone.target_date && <span className="muted text-[11px]">{formatShortDate(milestone.target_date)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

export function GoalsPage() {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState("Active");
  const [form, setForm] = useState<Goal | "new" | null>(null);
  const [detailGoal, setDetailGoal] = useState<Goal | null>(null);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const [milestoneDrafts, setMilestoneDrafts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);

  const path = useMemo(() => `/goals${buildQuery({ status: statusFilter === "All" ? "" : statusFilter })}`, [statusFilter]);
  const { data, loading, error, reload } = useApi<{ items: Goal[] }>(path);
  const goals = data?.items ?? [];

  const toggleMilestone = async (goal: Goal, id: number) => {
    setBusy(id);
    try {
      await api.post(`/goals/milestones/${id}/toggle`);
      reload();
    } catch {
      toast.error("Could not update milestone");
    } finally {
      setBusy(null);
    }
  };

  const addMilestone = async (goal: Goal) => {
    const title = (milestoneDrafts[goal.id] || "").trim();
    if (!title) return;
    try {
      await api.post(`/goals/${goal.id}/milestones`, { title });
      setMilestoneDrafts((current) => ({ ...current, [goal.id]: "" }));
      reload();
    } catch {
      toast.error("Could not add milestone");
    }
  };

  const deleteMilestone = async (goal: Goal, id: number) => {
    try {
      await api.delete(`/goals/milestones/${id}`);
      reload();
    } catch {
      toast.error("Could not delete milestone");
    }
  };

  const removeGoal = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/goals/${deleting.id}`);
      toast.success("Goal deleted");
      setDeleting(null);
      reload();
    } catch {
      toast.error("Could not delete goal");
    }
  };

  const activeCount = goals.filter((goal) => goal.status === "Active").length;
  const completedCount = goals.filter((goal) => goal.status === "Completed").length;
  const avg = goals.length ? Math.round(goals.reduce((sum, goal) => sum + goal.progress_percentage, 0) / goals.length) : 0;

  return (
    <div>
      <PageHeader
        title="Goals"
        subtitle="Turn intentions into milestones"
        actions={<button type="button" className="btn-primary" onClick={() => setForm("new")}><Icon name="plus" size={16} /> <span className="hidden sm:inline">New goal</span></button>}
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        <StatCard label="Active" value={activeCount} icon="goals" tone="primary" />
        <StatCard label="Completed" value={completedCount} icon="check" tone="success" />
        <StatCard label="Avg progress" value={`${avg}%`} icon="analytics" />
      </div>

      <Tabs
        items={[
          { value: "Active", label: "Active" },
          { value: "Completed", label: "Completed" },
          { value: "Paused", label: "Paused" },
          { value: "All", label: "All" },
        ]}
        value={statusFilter}
        onChange={setStatusFilter}
        className="mb-4"
      />

      {loading && !data ? (
        <LoadingList rows={3} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : goals.length === 0 ? (
        <EmptyState icon="goals" title="No goals here" message="A goal gives your daily tasks a destination. Start with one that excites you." action={<button type="button" className="btn-primary" onClick={() => setForm("new")}><Icon name="plus" size={16} /> Create a goal</button>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {goals.map((goal) => (
            <div key={goal.id} className="card p-4">
              <div className="flex items-start gap-3">
                <Ring value={goal.progress_percentage} size={66} stroke={7}>
                  <span className="text-xs font-bold">{goal.progress_percentage}%</span>
                </Ring>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-1">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setDetailGoal(goal)}>
                      <p className="text-sm font-bold leading-tight">{goal.title}</p>
                    </button>
                    <div className="flex shrink-0 gap-0.5">
                      <button type="button" className="icon-btn h-7 w-7" onClick={() => setForm(goal)} aria-label="Edit goal"><Icon name="edit" size={13} /></button>
                      <button type="button" className="icon-btn h-7 w-7 hover:text-rose-500" onClick={() => setDeleting(goal)} aria-label="Delete goal"><Icon name="trash" size={13} /></button>
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <span className="chip">{goal.category}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", statusClass(goal.status))}>{goal.status}</span>
                    {goal.target_date && <span className="chip">By {formatShortDate(goal.target_date)}</span>}
                  </div>
                </div>
              </div>
              {goal.description && <p className="muted mt-2 line-clamp-2 text-xs">{goal.description}</p>}
              {goal.milestones.length > 0 && (
                <div className="mt-3 space-y-1">
                  {goal.milestones.map((milestone) => (
                    <div key={milestone.id} className="flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-[var(--card-soft)]">
                      <button
                        type="button"
                        disabled={busy === milestone.id}
                        onClick={() => void toggleMilestone(goal, milestone.id)}
                        aria-label={`Toggle ${milestone.title}`}
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition",
                          milestone.is_done ? "border-emerald-500 bg-emerald-500 text-white" : "border-[var(--border)] text-transparent",
                        )}
                      >
                        <Icon name="check" size={11} strokeWidth={3} />
                      </button>
                      <span className={cn("min-w-0 flex-1 truncate text-xs", milestone.is_done && "line-through opacity-60")}>{milestone.title}</span>
                      {milestone.target_date && <span className="muted text-[10px]">{formatShortDate(milestone.target_date)}</span>}
                      <button type="button" className="text-[var(--muted)] hover:text-rose-500" onClick={() => void deleteMilestone(goal, milestone.id)} aria-label="Delete milestone"><Icon name="x" size={12} /></button>
                    </div>
                  ))}
                </div>
              )}
              {goal.milestones.length === 0 && goal.notes && <p className="muted mt-2 text-xs">{goal.notes}</p>}
              <div className="mt-3 flex gap-1.5">
                <input
                  className="input py-1.5 text-xs"
                  placeholder="Add a milestone..."
                  value={milestoneDrafts[goal.id] || ""}
                  onChange={(event) => setMilestoneDrafts((current) => ({ ...current, [goal.id]: event.target.value }))}
                  onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addMilestone(goal); } }}
                />
                <button type="button" className="btn-secondary shrink-0 px-2.5 py-1.5 text-xs" onClick={() => void addMilestone(goal)}><Icon name="plus" size={13} /></button>
              </div>
              <ProgressBar value={goal.progress_percentage} className="mt-2 h-1" />
            </div>
          ))}
        </div>
      )}

      {form && <GoalForm goal={form} onClose={() => setForm(null)} onSaved={reload} />}
      {detailGoal && (
        <GoalDetailModal
          goal={detailGoal}
          onClose={() => setDetailGoal(null)}
          onEdit={() => { setDetailGoal(null); setForm(detailGoal); }}
          onDelete={() => { setDetailGoal(null); setDeleting(detailGoal); }}
        />
      )}
      <ConfirmDialog open={Boolean(deleting)} title="Delete goal?" message={`"${deleting?.title ?? ""}" and its milestones will be removed.`} onClose={() => setDeleting(null)} onConfirm={() => void removeGoal()} />
    </div>
  );
}
