import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { Sparkline } from "../components/charts";
import {
  Badge,
  ConfirmDialog,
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
import { api, isOfflineError } from "../lib/api";
import type { Exam, ExamSubject, ExamTopic, MockAnalyticsData, MockScore, MockTest, RevisionQueueItem, StudyCalendarData, StudySession } from "../lib/types";
import { useApi } from "../lib/useApi";
import { cn, formatDate, formatShortDate, minutesToHm, priorityClass, statusClass, todayISO } from "../lib/utils";

const EXAM_STATUSES = ["Not Started", "Preparing", "On Track", "Needs Attention", "Complete"];
const TOPIC_STATUSES = ["Not Started", "Learning", "Practiced", "Completed", "Needs Revision"];
const REVISION_STATUSES = ["Not Started", "Due", "Done"];
const PRIORITIES = ["Critical", "High", "Medium", "Low"];

function ExamForm({ exam, onClose, onSaved }: { exam: Exam | "new"; onClose: () => void; onSaved: () => void }) {
  const isNew = exam === "new";
  const toast = useToast();
  const [name, setName] = useState(isNew ? "" : exam.name);
  const [organization, setOrganization] = useState(isNew ? "" : exam.organization);
  const [notification, setNotification] = useState(isNew ? "" : exam.notification_date || "");
  const [deadline, setDeadline] = useState(isNew ? "" : exam.application_deadline || "");
  const [examDate, setExamDate] = useState(isNew ? "" : exam.exam_date || "");
  const [admitCard, setAdmitCard] = useState(isNew ? "" : exam.admit_card_date || "");
  const [stage, setStage] = useState(isNew ? "Notification" : exam.stage);
  const [preparation, setPreparation] = useState(isNew ? "Not Started" : exam.preparation_status);
  const [eligibility, setEligibility] = useState(isNew ? "" : exam.eligibility_notes);
  const [notes, setNotes] = useState(isNew ? "" : exam.notes);
  const [links, setLinks] = useState<{ label: string; url: string }[]>(
    isNew
      ? []
      : (exam.important_links || []).map((link) => ({ label: link.label || "", url: link.url || "" })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      name: name.trim(),
      organization,
      notification_date: notification || null,
      application_deadline: deadline || null,
      exam_date: examDate || null,
      admit_card_date: admitCard || null,
      stage,
      preparation_status: preparation,
      eligibility_notes: eligibility,
      notes,
      important_links: links.filter((link) => link.url.trim()),
    };
    try {
      if (isNew) await api.post("/exams", payload);
      else await api.patch(`/exams/${exam.id}`, payload);
      toast.success(isNew ? "Exam added" : "Exam updated");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save exam");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={isNew ? "Add exam" : "Edit exam"}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="exam-form" className="btn-primary" disabled={busy}>
            {busy && <Spinner size={15} />} {isNew ? "Add exam" : "Save"}
          </button>
        </>
      }
    >
      <form id="exam-form" onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Exam name" className="sm:col-span-2">
            <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. SSC CGL 2026" required autoFocus />
          </Field>
          <Field label="Organization">
            <input className="input" value={organization} onChange={(event) => setOrganization(event.target.value)} placeholder="SSC" />
          </Field>
          <Field label="Stage">
            <input className="input" value={stage} onChange={(event) => setStage(event.target.value)} placeholder="Notification" />
          </Field>
          <Field label="Notification date">
            <input type="date" className="input" value={notification} onChange={(event) => setNotification(event.target.value)} />
          </Field>
          <Field label="Application deadline">
            <input type="date" className="input" value={deadline} onChange={(event) => setDeadline(event.target.value)} />
          </Field>
          <Field label="Exam date">
            <input type="date" className="input" value={examDate} onChange={(event) => setExamDate(event.target.value)} />
          </Field>
          <Field label="Admit card date">
            <input type="date" className="input" value={admitCard} onChange={(event) => setAdmitCard(event.target.value)} />
          </Field>
          <Field label="Preparation status">
            <select className="input" value={preparation} onChange={(event) => setPreparation(event.target.value)}>
              {EXAM_STATUSES.map((status) => <option key={status}>{status}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Eligibility notes">
          <textarea className="input min-h-[60px]" value={eligibility} onChange={(event) => setEligibility(event.target.value)} />
        </Field>
        <Field label="Notes">
          <textarea className="input min-h-[60px]" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        <div>
          <span className="label">Important links</span>
          <div className="space-y-2">
            {links.map((link, index) => (
              <div key={index} className="flex gap-2">
                <input
                  className="input w-1/3"
                  value={link.label}
                  placeholder="Label"
                  onChange={(event) => setLinks((current) => current.map((item, i) => (i === index ? { ...item, label: event.target.value } : item)))}
                />
                <input
                  className="input flex-1"
                  value={link.url}
                  placeholder="https://..."
                  onChange={(event) => setLinks((current) => current.map((item, i) => (i === index ? { ...item, url: event.target.value } : item)))}
                />
                <button type="button" className="icon-btn shrink-0" onClick={() => setLinks((current) => current.filter((_, i) => i !== index))} aria-label="Remove link">
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}
            <button type="button" className="btn-ghost text-xs" onClick={() => setLinks((current) => [...current, { label: "", url: "" }])}>
              <Icon name="plus" size={14} /> Add link
            </button>
          </div>
        </div>
        {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">{error}</p>}
      </form>
    </Modal>
  );
}

function TopicForm({
  topic,
  subjectId,
  onClose,
  onSaved,
}: {
  topic: ExamTopic | null;
  subjectId: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(topic?.name || "");
  const [priority, setPriority] = useState(topic?.priority || "Medium");
  const [learning, setLearning] = useState(topic?.learning_status || "Not Started");
  const [revision, setRevision] = useState(topic?.revision_status || "Not Started");
  const [completion, setCompletion] = useState(String(topic?.completion_percentage ?? 0));
  const [minutes, setMinutes] = useState(String(topic?.study_minutes ?? 0));
  const [notes, setNotes] = useState(topic?.notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      name: name.trim(),
      priority,
      learning_status: learning,
      revision_status: revision,
      completion_percentage: Math.max(0, Math.min(100, Number(completion) || 0)),
      study_minutes: Math.max(0, Number(minutes) || 0),
      notes,
    };
    try {
      if (topic) await api.patch(`/exams/topics/${topic.id}`, payload);
      else await api.post(`/exams/subjects/${subjectId}/topics`, payload);
      toast.success(topic ? "Topic updated" : "Topic added");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save topic");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={topic ? "Edit topic" : "Add topic"}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="topic-form" className="btn-primary" disabled={busy}>
            {busy && <Spinner size={15} />} Save
          </button>
        </>
      }
    >
      <form id="topic-form" onSubmit={submit} className="space-y-3">
        <Field label="Topic name">
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Priority">
            <select className="input" value={priority} onChange={(event) => setPriority(event.target.value)}>
              {PRIORITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Learning status">
            <select className="input" value={learning} onChange={(event) => setLearning(event.target.value)}>
              {TOPIC_STATUSES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Revision status">
            <select className="input" value={revision} onChange={(event) => setRevision(event.target.value)}>
              {REVISION_STATUSES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Completion %">
            <input type="number" min={0} max={100} className="input" value={completion} onChange={(event) => setCompletion(event.target.value)} />
          </Field>
          <Field label="Study minutes">
            <input type="number" min={0} className="input" value={minutes} onChange={(event) => setMinutes(event.target.value)} />
          </Field>
        </div>
        <Field label="Notes / resources">
          <textarea className="input min-h-[70px]" value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

function ExamCard({ exam, onEdit }: { exam: Exam; onEdit: (exam: Exam) => void }) {
  const stats = exam.stats;
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link to={`/exams/${exam.id}`} className="block truncate text-base font-bold tracking-tight hover:text-[var(--primary)]">
            {exam.name}
          </Link>
          <p className="muted mt-0.5 text-xs">{exam.organization || "Government exam"} · {exam.stage}</p>
        </div>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", statusClass(exam.preparation_status))}>
          {exam.preparation_status}
        </span>
      </div>
      <div className="mt-3 flex items-center gap-4">
        <Ring value={stats.topic_progress} size={62} stroke={7}>
          <span className="text-xs font-bold">{stats.topic_progress}%</span>
        </Ring>
        <div className="grid flex-1 grid-cols-2 gap-x-3 gap-y-1 text-xs">
          <span className="muted">Topics</span>
          <span className="text-right font-semibold">{stats.completed_topics}/{stats.topics}</span>
          <span className="muted">Mocks</span>
          <span className="text-right font-semibold">{stats.mock_count} · avg {stats.avg_mock_percent}%</span>
          <span className="muted">Study</span>
          <span className="text-right font-semibold">{minutesToHm(stats.study_minutes)}</span>
        </div>
      </div>
      {exam.subjects.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-[var(--border)] pt-3">
          {exam.subjects.slice(0, 4).map((subject) => (
            <div key={subject.id} className="flex items-center gap-2 text-[11px]">
              <span className="w-24 shrink-0 truncate font-medium">{subject.name}</span>
              <ProgressBar value={subject.coverage_percentage ?? 0} className="flex-1" />
              <span className="muted w-9 shrink-0 text-right font-semibold">{subject.coverage_percentage ?? 0}%</span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
        <div className="flex min-w-0 items-center gap-1.5 text-xs">
          <Icon name="calendar" size={14} className="text-[var(--muted)]" />
          <span className="muted truncate">
            {exam.exam_date ? formatDate(exam.exam_date) : "Date TBA"}
            {stats.days_remaining !== null && stats.days_remaining >= 0 && ` · ${stats.days_remaining}d left`}
          </span>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" className="icon-btn h-8 w-8" onClick={() => onEdit(exam)} aria-label="Edit exam">
            <Icon name="edit" size={14} />
          </button>
          <Link to={`/exams/${exam.id}`} className="icon-btn h-8 w-8" aria-label="Open exam">
            <Icon name="chevron-right" size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
}

function StudyCalendarCard() {
  const { data } = useApi<StudyCalendarData>("/exams/study-calendar?days=182");
  if (!data || !data.days.length) return null;
  const byDate = new Map(data.days.map((day) => [day.date, day.minutes]));
  const start = data.days[0].date;
  const lead = new Date(`${start}T12:00:00`).getDay();
  const total = data.days.length;
  const cells: ({ date: string; minutes: number } | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...data.days.map((day) => ({ date: day.date, minutes: byDate.get(day.date) ?? 0 })),
  ];
  void total;
  const shade = (minutes: number) =>
    minutes >= 120
      ? "bg-emerald-600"
      : minutes >= 60
        ? "bg-emerald-500"
        : minutes >= 30
          ? "bg-emerald-400/70"
          : minutes > 0
            ? "bg-emerald-300/50"
            : "bg-[var(--card-soft)]";
  return (
    <section className="card mb-4 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="section-title">Study streak</p>
        <span className="muted text-[11px]">
          {data.streak_days}d streak · {data.active_days} active days · {minutesToHm(data.total_minutes)} total
        </span>
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="grid grid-flow-col grid-rows-7 gap-1" style={{ gridAutoColumns: "13px", width: "max-content" }}>
          {cells.map((cell, index) =>
            cell === null ? (
              <span key={`lead-${index}`} className="aspect-square w-full opacity-0" aria-hidden />
            ) : (
              <span
                key={cell.date}
                title={`${cell.date} · ${cell.minutes} min`}
                className={cn("aspect-square w-full rounded-[3px]", shade(cell.minutes))}
              />
            ),
          )}
        </div>
      </div>
      <div className="muted mt-2 flex items-center gap-1.5 text-[10px] font-medium">
        Less
        {["bg-[var(--card-soft)]", "bg-emerald-300/50", "bg-emerald-400/70", "bg-emerald-500", "bg-emerald-600"].map((cls) => (
          <span key={cls} className={cn("h-2.5 w-2.5 rounded-[3px]", cls)} />
        ))}
        More · last 6 months
      </div>
    </section>
  );
}

function MockAnalyticsCard() {
  const { data } = useApi<MockAnalyticsData>("/exams/analytics");
  if (!data || !data.mocks_v2.length) return null;
  const recent = [...data.mocks_v2].reverse().slice(0, 5);
  return (
    <section className="card mb-4 p-4">
      <p className="section-title mb-3">Mock analytics</p>
      {data.subjects_v2.length > 0 && (
        <div className="mb-3 space-y-2">
          {data.subjects_v2.map((row) => (
            <div key={row.subject} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-semibold">{row.subject}</span>
                  <span className="muted shrink-0">
                    avg {row.avg_percent}% · latest {row.latest_percent}%
                    <span className={row.delta_percent >= 0 ? "text-emerald-500" : "text-rose-500"}>
                      {" "}{row.delta_percent >= 0 ? "▲" : "▼"}{Math.abs(row.delta_percent)}
                    </span>
                  </span>
                </div>
                <Sparkline values={row.sparkline} />
              </div>
            </div>
          ))}
        </div>
      )}
      {data.weak_areas.length > 0 && (
        <div className="mb-3 rounded-xl bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-700 dark:text-amber-200">
          <span className="font-bold">Weak areas: </span>
          {data.weak_areas.map((area) => area.advice).join(" ")}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {recent.map((mock) => (
          <span key={mock.id} className="chip" title={`${mock.date}`}>
            {mock.name}: {mock.percent}% · acc {mock.accuracy}% · {mock.time_per_question_sec}s/q
          </span>
        ))}
      </div>
    </section>
  );
}

function RevisionQueueCard() {
  const toast = useToast();
  const navigate = useNavigate();
  const { data, loading, reload } = useApi<{ items: RevisionQueueItem[] }>("/exams/revision-queue?limit=8");
  const items = data?.items ?? [];

  const markRevised = async (item: RevisionQueueItem) => {
    try {
      await api.patch(`/exams/topics/${item.id}`, { revision_status: "Done", learning_status: "Practiced" });
      toast.success(`Revised: ${item.name}`);
      reload();
    } catch {
      toast.error("Could not update topic");
    }
  };

  if (loading && !data) return <div className="skeleton mb-4 h-28" />;
  if (!items.length) return null;

  return (
    <section className="card mb-4 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="section-title">Revision queue</p>
        <span className="muted text-[11px]">Weakest topics first</span>
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{item.name}</p>
              <p className="muted truncate text-[11px]">
                {item.exam_name}
                {item.subject ? ` · ${item.subject}` : ""}
                {item.days_left !== null ? ` · ${item.days_left}d left` : ""}
                {` · ${item.completion_percentage}% done`}
              </p>
            </div>
            <Badge className={priorityClass(item.priority)}>{item.priority}</Badge>
            <button
              type="button"
              className="chip"
              onClick={() => void api.post("/flashcards/from-topic", { topic_id: item.id }).then(() => toast.success(`Flashcard created from ${item.name}`)).catch(() => toast.error("Could not create flashcard"))}
            >
              <Icon name="brain" size={11} /> Card
            </button>
            <button type="button" className="chip" onClick={() => void markRevised(item)}>
              <Icon name="check" size={11} /> Revised
            </button>
            <Link to={`/exams/${item.exam_id}`} className="icon-btn h-7 w-7" aria-label="Open exam">
              <Icon name="chevron-right" size={13} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ExamsPage() {
  const { data, loading, error, reload } = useApi<{ items: Exam[] }>("/exams");
  const [editing, setEditing] = useState<Exam | "new" | null>(null);
  const [deleting, setDeleting] = useState<Exam | null>(null);

  const remove = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/exams/${deleting.id}`);
      setDeleting(null);
      reload();
    } catch {
      /* ignore */
    }
  };

  const exams = data?.items ?? [];
  const upcoming = exams.filter((exam) => exam.stats.days_remaining !== null && exam.stats.days_remaining >= 0);
  const totalStudy = exams.reduce((sum, exam) => sum + exam.stats.study_minutes, 0);

  return (
    <div>
      <PageHeader
        title="Exams"
        subtitle="Track syllabus, study time and mocks"
        actions={
          <button type="button" className="btn-primary" onClick={() => setEditing("new")}>
            <Icon name="plus" size={16} /> <span className="hidden sm:inline">Add exam</span>
          </button>
        }
      />

      <RevisionQueueCard />
      <StudyCalendarCard />
      <MockAnalyticsCard />

      {exams.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Exams" value={exams.length} icon="exam" tone="primary" />
          <StatCard label="Upcoming" value={upcoming.length} icon="calendar" />
          <StatCard label="Study time" value={minutesToHm(totalStudy)} icon="clock" />
          <StatCard label="Mock tests" value={exams.reduce((sum, exam) => sum + exam.stats.mock_count, 0)} icon="analytics" />
        </div>
      )}

      {loading && !data ? (
        <LoadingList rows={3} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : exams.length === 0 ? (
        <EmptyState
          icon="exam"
          title="No exams yet"
          message="Add your target exams — SSC CGL, banking, GATE or anything else — and LifeOS will track the syllabus, study time and mocks."
          action={<button type="button" className="btn-primary" onClick={() => setEditing("new")}><Icon name="plus" size={16} /> Add your first exam</button>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {exams.map((exam) => <ExamCard key={exam.id} exam={exam} onEdit={setEditing} />)}
        </div>
      )}

      {editing && <ExamForm exam={editing} onClose={() => setEditing(null)} onSaved={reload} />}

      {editing && editing !== "new" && (
        <div className="fixed bottom-20 right-4 z-[75] lg:bottom-6">
          <button type="button" className="btn-danger shadow-soft" onClick={() => { setDeleting(editing); setEditing(null); }}>
            <Icon name="trash" size={15} /> Delete
          </button>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete exam?"
        message={`"${deleting?.name ?? ""}" and all its subjects, topics and mock tests will be removed.`}
        onClose={() => setDeleting(null)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}

type DetailTab = "syllabus" | "study" | "mocks";

export function ExamDetailPage() {
  const { examId } = useParams();
  const id = Number(examId);
  const navigate = useNavigate();
  const toast = useToast();
  const examState = useApi<Exam>(Number.isFinite(id) ? `/exams/${id}` : null);
  const sessionsState = useApi<{ items: StudySession[] }>(Number.isFinite(id) ? `/exams/sessions?exam_id=${id}` : null);
  const mocksState = useApi<{ items: MockTest[] }>(Number.isFinite(id) ? `/exams/mocks?exam_id=${id}` : null);
  const [tab, setTab] = useState<DetailTab>("syllabus");
  const [editingExam, setEditingExam] = useState(false);
  const [subjectName, setSubjectName] = useState("");
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [topicForm, setTopicForm] = useState<{ topic: ExamTopic | null; subjectId: number } | null>(null);
  const [topicDraft, setTopicDraft] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const exam = examState.data;
  const sessions = useMemo(() => sessionsState.data?.items ?? [], [sessionsState.data]);
  const mocks = useMemo(() => mocksState.data?.items ?? [], [mocksState.data]);

  useEffect(() => {
    if (exam && expanded.size === 0) {
      setExpanded(new Set(exam.subjects.slice(0, 1).map((subject) => subject.id)));
    }
  }, [exam, expanded.size]);

  const reloadAll = () => {
    examState.reload();
    sessionsState.reload();
    mocksState.reload();
  };

  const patchExam = async (patch: Record<string, unknown>) => {
    try {
      await api.patch(`/exams/${id}`, patch);
      examState.reload();
      toast.success("Exam updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update exam");
    }
  };

  const addSubject = async () => {
    const name = subjectName.trim();
    if (!name) return;
    setBusy("subject");
    try {
      await api.post(`/exams/${id}/subjects`, { name, sort_order: exam?.subjects.length ?? 0 });
      setSubjectName("");
      examState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add subject");
    } finally {
      setBusy(null);
    }
  };

  const removeSubject = async (subjectId: number) => {
    if (!window.confirm("Delete this subject and all its topics?")) return;
    try {
      await api.delete(`/exams/subjects/${subjectId}`);
      examState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete subject");
    }
  };

  const addTopic = async (subject: ExamSubject) => {
    const name = (topicDraft[subject.id] || "").trim();
    if (!name) return;
    setBusy(`topic-${subject.id}`);
    try {
      await api.post(`/exams/subjects/${subject.id}/topics`, { name });
      setTopicDraft((current) => ({ ...current, [subject.id]: "" }));
      examState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add topic");
    } finally {
      setBusy(null);
    }
  };

  const patchTopic = async (topic: ExamTopic, patch: Record<string, unknown>, key: string) => {
    setBusy(key);
    try {
      await api.patch(`/exams/topics/${topic.id}`, patch);
      examState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update topic");
    } finally {
      setBusy(null);
    }
  };

  const deleteTopic = async (topic: ExamTopic) => {
    if (!window.confirm(`Delete topic "${topic.name}"?`)) return;
    try {
      await api.delete(`/exams/topics/${topic.id}`);
      examState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete topic");
    }
  };

  if (examState.loading && !exam) {
    return <div className="space-y-3"><LoadingList rows={4} /></div>;
  }
  if (examState.error || !exam) {
    return <ErrorState message={examState.error || "Exam not found"} onRetry={reloadAll} />;
  }

  const stats = exam.stats;
  const mocksTrend = mocks.map((mock) => (mock.total_marks ? Math.round((mock.marks_obtained / mock.total_marks) * 100) : 0));
  const mockLabels = mocks.map((mock) => mock.taken_on);

  return (
    <div>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <Link to="/exams" className="icon-btn mt-0.5 shrink-0" aria-label="Back to exams">
            <Icon name="chevron-left" size={18} />
          </Link>
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{exam.name}</h1>
            <p className="muted mt-0.5 text-sm">
              {exam.organization || "Government exam"} · {exam.stage}
              {exam.exam_date && ` · ${formatDate(exam.exam_date)}`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <button type="button" className="icon-btn" onClick={() => setEditingExam(true)} aria-label="Edit exam">
            <Icon name="edit" size={17} />
          </button>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label="Days left" value={stats.days_remaining === null ? "—" : Math.max(0, stats.days_remaining)} icon="calendar" tone={stats.days_remaining !== null && stats.days_remaining <= 14 ? "warning" : "primary"} hint={stats.next_date ? `Next: ${formatShortDate(stats.next_date)}` : undefined} />
        <StatCard label="Syllabus" value={`${stats.topic_progress}%`} hint={`${stats.completed_topics}/${stats.topics} topics done`} icon="book" />
        <StatCard label="Study time" value={minutesToHm(stats.study_minutes)} icon="clock" />
        <StatCard label="Mocks" value={stats.mock_count} hint={`Best ${stats.best_mock_percent}% · Avg ${stats.avg_mock_percent}%`} icon="analytics" />
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {exam.important_links.map((link, index) =>
          link.url ? (
            <a key={index} href={link.url} target="_blank" rel="noreferrer" className="chip chip-primary gap-1.5 hover:underline">
              <Icon name="external" size={12} /> {link.label || link.url}
            </a>
          ) : null,
        )}
        {exam.application_deadline && (
          <Badge className={cn("gap-1.5", exam.application_deadline < todayISO() ? "text-rose-500" : "")}>
            <Icon name="alert" size={12} /> Apply by {formatDate(exam.application_deadline)}
          </Badge>
        )}
      </div>

      <Tabs
        items={[
          { value: "syllabus", label: "Syllabus" },
          { value: "study", label: "Study log" },
          { value: "mocks", label: "Mock tests" },
        ]}
        value={tab}
        onChange={setTab}
        className="mb-4"
      />

      {tab === "syllabus" && (
        <div className="space-y-3">
          {exam.subjects.length === 0 && (
            <EmptyState icon="book" title="No subjects yet" message="Add subjects like Quantitative Aptitude, Reasoning, English or General Awareness." />
          )}
          {exam.subjects.map((subject) => {
            const isOpen = expanded.has(subject.id);
            const done = subject.topics.filter((topic) => topic.learning_status === "Completed").length;
            const progress = subject.topics.length ? Math.round(subject.topics.reduce((sum, topic) => sum + topic.completion_percentage, 0) / subject.topics.length) : 0;
            return (
              <div key={subject.id} className="card overflow-hidden">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 p-4 text-left"
                  onClick={() =>
                    setExpanded((current) => {
                      const next = new Set(current);
                      if (next.has(subject.id)) next.delete(subject.id);
                      else next.add(subject.id);
                      return next;
                    })
                  }
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-xs font-bold text-[var(--primary)]">
                    {progress}%
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{subject.name}</p>
                    <p className="muted text-xs">{done}/{subject.topics.length} topics completed</p>
                    <ProgressBar value={progress} className="mt-1.5 h-1.5" />
                  </div>
                  <Icon name={isOpen ? "chevron-down" : "chevron-right"} size={18} className="shrink-0 text-[var(--muted)]" />
                </button>
                {isOpen && (
                  <div className="border-t border-[var(--border)] px-3 pb-3 pt-2">
                    <div className="space-y-1.5">
                      {subject.topics.map((topic) => (
                        <div key={topic.id} className="rounded-xl border border-[var(--border)] p-2.5">
                          <div className="flex items-center gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{topic.name}</p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                                <span className={cn("rounded-full px-1.5 py-0.5 font-semibold", priorityClass(topic.priority))}>{topic.priority}</span>
                                <span className="muted">{topic.completion_percentage}%</span>
                                <span className="muted">· {minutesToHm(topic.study_minutes)}</span>
                                <span className={cn("rounded-full px-1.5 py-0.5 font-semibold", statusClass(topic.learning_status))}>{topic.learning_status}</span>
                              </div>
                              <ProgressBar value={topic.completion_percentage} className="mt-1.5 h-1" />
                            </div>
                            <select
                              className="input max-w-[130px] shrink-0 px-2 py-1.5 text-xs"
                              value={topic.learning_status}
                              disabled={busy === `topic-status-${topic.id}`}
                              onChange={(event) =>
                                void patchTopic(
                                  topic,
                                  {
                                    learning_status: event.target.value,
                                    ...(event.target.value === "Completed" ? { completion_percentage: 100 } : {}),
                                  },
                                  `topic-status-${topic.id}`,
                                )
                              }
                            >
                              {TOPIC_STATUSES.map((status) => <option key={status}>{status}</option>)}
                            </select>
                            <button type="button" className="icon-btn h-7 w-7" onClick={() => setTopicForm({ topic, subjectId: subject.id })} aria-label="Edit topic">
                              <Icon name="edit" size={13} />
                            </button>
                            <button type="button" className="icon-btn h-7 w-7 hover:text-rose-500" onClick={() => void deleteTopic(topic)} aria-label="Delete topic">
                              <Icon name="trash" size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        className="input py-2 text-sm"
                        placeholder={`Add a topic to ${subject.name}`}
                        value={topicDraft[subject.id] || ""}
                        onChange={(event) => setTopicDraft((current) => ({ ...current, [subject.id]: event.target.value }))}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void addTopic(subject);
                          }
                        }}
                      />
                      <button type="button" className="btn-secondary shrink-0 py-2" disabled={busy === `topic-${subject.id}`} onClick={() => void addTopic(subject)}>
                        <Icon name="plus" size={14} /> Add
                      </button>
                      <button type="button" className="icon-btn h-[38px] w-[38px] shrink-0 hover:text-rose-500" onClick={() => void removeSubject(subject.id)} aria-label="Delete subject">
                        <Icon name="trash" size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <div className="card flex gap-2 p-3">
            <input
              className="input"
              placeholder="New subject name"
              value={subjectName}
              onChange={(event) => setSubjectName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void addSubject();
                }
              }}
            />
            <button type="button" className="btn-primary shrink-0" onClick={() => void addSubject()} disabled={busy === "subject"}>
              <Icon name="plus" size={15} /> Subject
            </button>
          </div>
        </div>
      )}

      {tab === "study" && (
        <StudyTab
          exam={exam}
          sessions={sessions}
          loading={sessionsState.loading}
          onChanged={reloadAll}
        />
      )}

      {tab === "mocks" && (
        <div className="space-y-3">
          {mocks.length > 1 && (
            <div className="card p-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold">Score trend</p>
                <span className="muted text-xs">last {Math.min(mocks.length, 12)} mocks</span>
              </div>
              <Sparkline values={mocksTrend.slice(-12)} labels={mockLabels.slice(-12).map((date) => formatShortDate(date))} />
            </div>
          )}
          <MockTab exam={exam} mocks={mocks} loading={mocksState.loading} onChanged={reloadAll} />
        </div>
      )}

      {editingExam && <ExamForm exam={exam} onClose={() => setEditingExam(false)} onSaved={reloadAll} />}
      {topicForm && (
        <TopicForm
          topic={topicForm.topic}
          subjectId={topicForm.subjectId}
          onClose={() => setTopicForm(null)}
          onSaved={reloadAll}
        />
      )}

      <div className="mt-6 flex justify-center">
        <button
          type="button"
          className="btn-ghost text-xs text-rose-500"
          onClick={async () => {
            if (!window.confirm(`Delete "${exam.name}" permanently?`)) return;
            await api.delete(`/exams/${id}`);
            navigate("/exams");
          }}
        >
          <Icon name="trash" size={14} /> Delete this exam
        </button>
      </div>
      {exam.notes && (
        <div className="card mt-4 p-4">
          <p className="label">Notes</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{exam.notes}</p>
        </div>
      )}
    </div>
  );
}

function StudyTab({
  exam,
  sessions,
  loading,
  onChanged,
}: {
  exam: Exam;
  sessions: StudySession[];
  loading: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [subjectId, setSubjectId] = useState<string>("");
  const [topicId, setTopicId] = useState<string>("");
  const [mode, setMode] = useState("Focus");
  const [minutes, setMinutes] = useState("");
  const [notes, setNotes] = useState("");
  const [running, setRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [busy, setBusy] = useState(false);

  const subject = exam.subjects.find((item) => String(item.id) === subjectId);
  const topic = subject?.topics.find((item) => String(item.id) === topicId);

  useEffect(() => {
    if (!running || !startedAt) return;
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [running, startedAt]);

  const saveSession = async (durationMinutes: number) => {
    if (durationMinutes <= 0) {
      toast.error("Log at least one minute.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/exams/sessions", {
        exam_id: exam.id,
        subject_id: subjectId ? Number(subjectId) : null,
        topic_id: topicId ? Number(topicId) : null,
        duration_minutes: durationMinutes,
        mode,
        notes,
      });
      toast.success(`Logged ${minutesToHm(durationMinutes)} of study`);
      setMinutes("");
      setNotes("");
      setRunning(false);
      setStartedAt(null);
      setElapsed(0);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not log session");
    } finally {
      setBusy(false);
    }
  };

  const today = todayISO();
  const todayMinutes = sessions
    .filter((session) => session.started_at.slice(0, 10) === today)
    .reduce((sum, session) => sum + session.duration_minutes, 0);

  return (
    <div className="grid gap-3 lg:grid-cols-[1.1fr_0.9fr]">
      <div className="space-y-3">
        <div className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm font-semibold">Study timer</p>
            <span className="chip chip-primary">{minutesToHm(todayMinutes)} today</span>
          </div>
          <div className="mb-3 flex items-center justify-center rounded-2xl bg-[var(--card-soft)] py-6">
            <div className="text-center">
              <p className="text-4xl font-extrabold tabular-nums tracking-tight">
                {String(Math.floor(elapsed / 3600)).padStart(2, "0")}:{String(Math.floor((elapsed % 3600) / 60)).padStart(2, "0")}:{String(elapsed % 60).padStart(2, "0")}
              </p>
              <p className="muted mt-1 text-xs">{running ? "Focus mode running" : "Ready when you are"}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={running ? "btn-secondary" : "btn-primary"}
              onClick={() => {
                if (running) {
                  setRunning(false);
                } else {
                  setStartedAt(Date.now());
                  setElapsed(0);
                  setRunning(true);
                }
              }}
            >
              <Icon name={running ? "pause" : "play"} size={16} /> {running ? "Pause" : "Start"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={!running && elapsed === 0}
              onClick={() => {
                const duration = Math.max(1, Math.round(elapsed / 60));
                void saveSession(duration);
              }}
            >
              <Icon name="stop" size={16} /> Save session
            </button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <Field label="Subject">
              <select className="input" value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setTopicId(""); }}>
                <option value="">Unassigned</option>
                {exam.subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
            <Field label="Topic">
              <select className="input" value={topicId} onChange={(event) => setTopicId(event.target.value)} disabled={!subject}>
                <option value="">Any topic</option>
                {subject?.topics.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </Field>
          </div>
          <p className="muted mt-2 text-[11px]">
            {topic ? `Tracking ${topic.name}` : "Pick a subject and topic to boost its study minutes automatically."}
          </p>
        </div>

        <div className="card p-4">
          <p className="mb-3 text-sm font-semibold">Log manually</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Minutes">
              <input type="number" min={1} className="input" value={minutes} onChange={(event) => setMinutes(event.target.value)} placeholder="45" />
            </Field>
            <Field label="Mode">
              <select className="input" value={mode} onChange={(event) => setMode(event.target.value)}>
                {["Focus", "Pomodoro", "Deep work", "Revision", "Mock analysis", "Custom"].map((item) => <option key={item}>{item}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Notes" className="mt-2">
            <input className="input" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="What did you cover?" />
          </Field>
          <button type="button" className="btn-primary mt-3 w-full" disabled={busy} onClick={() => void saveSession(Number(minutes) || 0)}>
            {busy && <Spinner size={15} />} Log study time
          </button>
        </div>
      </div>

      <div className="card p-4">
        <p className="mb-3 text-sm font-semibold">Recent sessions</p>
        {loading ? (
          <LoadingList rows={4} />
        ) : sessions.length === 0 ? (
          <EmptyState icon="clock" title="No sessions yet" message="Start the timer and your study history will build here." />
        ) : (
          <div className="space-y-2">
            {sessions.slice(0, 12).map((session) => {
              const subject = exam.subjects.find((item) => item.id === session.subject_id);
              return (
                <div key={session.id} className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] px-3 py-2">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-[var(--primary)]">
                    <Icon name="clock" size={15} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{subject?.name || "General study"} · {minutesToHm(session.duration_minutes)}</p>
                    <p className="muted text-[11px]">{session.mode} · {formatDate(session.started_at)}</p>
                  </div>
                  <button
                    type="button"
                    className="icon-btn h-7 w-7 hover:text-rose-500"
                    aria-label="Delete session"
                    onClick={async () => {
                      if (!window.confirm("Delete this study session?")) return;
                      try {
                        await api.delete(`/exams/sessions/${session.id}`);
                        onChanged();
                      } catch {
                        toast.error("Could not delete session");
                      }
                    }}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function MockTab({
  exam,
  mocks,
  loading,
  onChanged,
}: {
  exam: Exam;
  mocks: MockTest[];
  loading: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [takenOn, setTakenOn] = useState(todayISO());
  const [totalMarks, setTotalMarks] = useState("200");
  const [marks, setMarks] = useState("");
  const [attempted, setAttempted] = useState("");
  const [correct, setCorrect] = useState("");
  const [incorrect, setIncorrect] = useState("");
  const [timeMinutes, setTimeMinutes] = useState("");
  const [mistakes, setMistakes] = useState("");
  const [notes, setNotes] = useState("");
  const [scores, setScores] = useState<MockScore[]>(
    exam.subjects.map((subject) => ({ subject_id: subject.id, subject_name: subject.name, marks_obtained: 0, total_marks: 0 })),
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post("/exams/mocks", {
        exam_id: exam.id,
        name: name.trim(),
        taken_on: takenOn,
        total_marks: Number(totalMarks) || 0,
        marks_obtained: Number(marks) || 0,
        attempted: Number(attempted) || 0,
        correct: Number(correct) || 0,
        incorrect: Number(incorrect) || 0,
        time_minutes: Number(timeMinutes) || 0,
        mistakes,
        improvement_notes: notes,
        scores: scores.filter((score) => score.total_marks > 0),
      });
      toast.success("Mock test saved");
      setFormOpen(false);
      setName("");
      setMarks("");
      setAttempted("");
      setCorrect("");
      setIncorrect("");
      setTimeMinutes("");
      setMistakes("");
      setNotes("");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save mock");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <p className="muted text-sm">{mocks.length} mock test(s) recorded</p>
        <button type="button" className="btn-primary px-3 py-1.5 text-xs" onClick={() => setFormOpen(true)}>
          <Icon name="plus" size={14} /> Add mock
        </button>
      </div>
      {loading ? (
        <LoadingList rows={3} />
      ) : mocks.length === 0 ? (
        <EmptyState icon="analytics" title="No mock tests yet" message="Record a mock to track scores, accuracy and weak subjects." />
      ) : (
        <div className="space-y-2">
          {[...mocks].reverse().map((mock) => {
            const percent = mock.total_marks ? Math.round((mock.marks_obtained / mock.total_marks) * 100) : 0;
            return (
              <div key={mock.id} className="card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{mock.name}</p>
                    <p className="muted text-xs">{formatDate(mock.taken_on)} {mock.time_minutes ? `· ${mock.time_minutes} min` : ""}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", percent >= 60 ? "bg-emerald-500/10 text-emerald-500" : "bg-amber-500/10 text-amber-500")}>{percent}%</span>
                    <button
                      type="button"
                      className="icon-btn h-7 w-7 hover:text-rose-500"
                      aria-label="Delete mock"
                      onClick={async () => {
                        if (!window.confirm(`Delete "${mock.name}"?`)) return;
                        await api.delete(`/exams/mocks/${mock.id}`);
                        onChanged();
                      }}
                    >
                      <Icon name="trash" size={13} />
                    </button>
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2 text-center text-[11px]">
                  <div className="rounded-lg bg-[var(--card-soft)] py-1.5"><p className="muted">Score</p><p className="font-semibold">{mock.marks_obtained}/{mock.total_marks}</p></div>
                  <div className="rounded-lg bg-[var(--card-soft)] py-1.5"><p className="muted">Attempted</p><p className="font-semibold">{mock.attempted}</p></div>
                  <div className="rounded-lg bg-[var(--card-soft)] py-1.5"><p className="muted">Accuracy</p><p className="font-semibold">{mock.accuracy}%</p></div>
                  <div className="rounded-lg bg-[var(--card-soft)] py-1.5"><p className="muted">Correct</p><p className="font-semibold">{mock.correct}</p></div>
                </div>
                {mock.scores.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {mock.scores.map((score) => (
                      <span key={score.id ?? score.subject_name} className="chip">
                        {score.subject_name}: {score.marks_obtained}/{score.total_marks}
                      </span>
                    ))}
                  </div>
                )}
                {mock.mistakes && <p className="muted mt-2 line-clamp-2 text-xs">Mistakes: {mock.mistakes}</p>}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Record a mock test" wide
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setFormOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" form="mock-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} Save mock</button>
          </>
        }
      >
        <form id="mock-form" onSubmit={submit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Mock name" className="sm:col-span-2">
              <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Full length mock #4" required autoFocus />
            </Field>
            <Field label="Taken on">
              <input type="date" className="input" value={takenOn} onChange={(event) => setTakenOn(event.target.value)} />
            </Field>
            <Field label="Total marks">
              <input type="number" min={0} className="input" value={totalMarks} onChange={(event) => setTotalMarks(event.target.value)} />
            </Field>
            <Field label="Marks obtained">
              <input type="number" min={0} className="input" value={marks} onChange={(event) => setMarks(event.target.value)} />
            </Field>
            <Field label="Attempted">
              <input type="number" min={0} className="input" value={attempted} onChange={(event) => setAttempted(event.target.value)} />
            </Field>
            <Field label="Correct">
              <input type="number" min={0} className="input" value={correct} onChange={(event) => setCorrect(event.target.value)} />
            </Field>
            <Field label="Incorrect">
              <input type="number" min={0} className="input" value={incorrect} onChange={(event) => setIncorrect(event.target.value)} />
            </Field>
            <Field label="Time (minutes)">
              <input type="number" min={0} className="input" value={timeMinutes} onChange={(event) => setTimeMinutes(event.target.value)} />
            </Field>
          </div>
          {scores.length > 0 && (
            <div>
              <span className="label">Subject breakdown</span>
              <div className="space-y-1.5">
                {scores.map((score, index) => (
                  <div key={score.subject_id ?? index} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{score.subject_name}</span>
                    <input
                      type="number"
                      min={0}
                      className="input w-20 px-2 py-1.5 text-xs"
                      placeholder="Marks"
                      value={score.marks_obtained || ""}
                      onChange={(event) => setScores((current) => current.map((item, i) => (i === index ? { ...item, marks_obtained: Number(event.target.value) || 0 } : item)))}
                    />
                    <span className="muted">/</span>
                    <input
                      type="number"
                      min={0}
                      className="input w-20 px-2 py-1.5 text-xs"
                      placeholder="Total"
                      value={score.total_marks || ""}
                      onChange={(event) => setScores((current) => current.map((item, i) => (i === index ? { ...item, total_marks: Number(event.target.value) || 0 } : item)))}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
          <Field label="Mistakes">
            <textarea className="input min-h-[60px]" value={mistakes} onChange={(event) => setMistakes(event.target.value)} placeholder="Silly errors, weak areas, time traps..." />
          </Field>
          <Field label="Improvement plan">
            <textarea className="input min-h-[60px]" value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
