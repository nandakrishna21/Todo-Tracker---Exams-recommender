import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Icon } from "../components/Icon";
import { Markdown } from "../components/Markdown";
import {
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
  Toggle,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { api, buildQuery } from "../lib/api";
import type { JournalEntry, Note } from "../lib/types";
import { useApi } from "../lib/useApi";
import { cn, formatDate, formatDateTime, todayISO } from "../lib/utils";

const NOTE_CATEGORIES = ["General", "Idea", "Learning", "Career", "Exam", "Journal", "Personal"];

function NoteForm({ note, onClose, onSaved }: { note: Note | "new"; onClose: () => void; onSaved: () => void }) {
  const isNew = note === "new";
  const toast = useToast();
  const [title, setTitle] = useState(isNew ? "" : note.title);
  const [content, setContent] = useState(isNew ? "" : note.content);
  const [category, setCategory] = useState(isNew ? "General" : note.category);
  const [tags, setTags] = useState(isNew ? "" : note.tags.join(", "));
  const [pinned, setPinned] = useState(isNew ? false : note.is_pinned);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      title: title.trim(),
      content,
      category,
      tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      is_pinned: pinned,
    };
    try {
      if (isNew) await api.post("/notes", payload);
      else await api.patch(`/notes/${note.id}`, payload);
      toast.success(isNew ? "Note created" : "Note saved");
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save note");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} wide title={isNew ? "New note" : "Edit note"}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="note-form" className="btn-primary" disabled={busy}>{busy && <Spinner size={15} />} Save note</button>
        </>
      }
    >
      <form id="note-form" onSubmit={submit} className="space-y-3">
        <Field label="Title">
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} required autoFocus />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <select className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
              {NOTE_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Tags">
            <input className="input" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="python, revision" />
          </Field>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="label mb-0">Content</span>
            <div className="flex gap-1 rounded-lg bg-[var(--card-soft)] p-0.5">
              <button type="button" onClick={() => setPreview(false)} className={cn("rounded-md px-2 py-1 text-[11px] font-semibold", !preview && "bg-[var(--surface)] shadow-sm")}>Write</button>
              <button type="button" onClick={() => setPreview(true)} className={cn("rounded-md px-2 py-1 text-[11px] font-semibold", preview && "bg-[var(--surface)] shadow-sm")}>Preview</button>
            </div>
          </div>
          {preview ? (
            <div className="min-h-[180px] rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
              {content.trim() ? <Markdown content={content} /> : <p className="muted text-sm">Nothing to preview yet.</p>}
            </div>
          ) : (
            <textarea className="input min-h-[180px] resize-y font-mono text-xs leading-relaxed" value={content} onChange={(event) => setContent(event.target.value)} placeholder="Markdown supported: **bold**, lists, links..." />
          )}
        </div>
        <Toggle checked={pinned} onChange={setPinned} label="Pin this note" description="Pinned notes stay at the top." />
        {error && <p className="text-xs font-medium text-rose-500">{error}</p>}
      </form>
    </Modal>
  );
}

function JournalTab() {
  const toast = useToast();
  const [entryDate, setEntryDate] = useState(todayISO());
  const [achievements, setAchievements] = useState("");
  const [challenges, setChallenges] = useState("");
  const [lessons, setLessons] = useState("");
  const [tomorrow, setTomorrow] = useState("");
  const [busy, setBusy] = useState(false);

  const journalState = useApi<JournalEntry>(`/notes/journal${buildQuery({ entry_date: entryDate })}`);
  const historyState = useApi<{ items: JournalEntry[] }>("/notes/journal/history?limit=30");

  const entry = journalState.data;
  useEffect(() => {
    if (!entry) return;
    setAchievements(entry.achievements);
    setChallenges(entry.challenges);
    setLessons(entry.lessons);
    setTomorrow(entry.tomorrow_priorities);
  }, [entry]);

  const save = async () => {
    setBusy(true);
    try {
      await api.put("/notes/journal", {
        entry_date: entryDate,
        achievements,
        challenges,
        lessons,
        tomorrow_priorities: tomorrow,
      });
      toast.success("Journal saved");
      journalState.reload();
      historyState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save journal");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="card p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold">Daily reflection</p>
            <p className="muted text-xs">{formatDate(entryDate, { weekday: "long", month: "long", day: "numeric" })}</p>
          </div>
          <input type="date" className="input w-auto py-1.5 text-xs" value={entryDate} max={todayISO()} onChange={(event) => setEntryDate(event.target.value)} />
        </div>
        {journalState.loading && !journalState.data ? (
          <LoadingList rows={4} />
        ) : (
          <div className="space-y-3">
            <Field label="What did you achieve today?">
              <textarea className="input min-h-[80px]" value={achievements} onChange={(event) => setAchievements(event.target.value)} placeholder="Even the small wins count..." />
            </Field>
            <Field label="What challenged you?">
              <textarea className="input min-h-[70px]" value={challenges} onChange={(event) => setChallenges(event.target.value)} />
            </Field>
            <Field label="What did you learn?">
              <textarea className="input min-h-[70px]" value={lessons} onChange={(event) => setLessons(event.target.value)} />
            </Field>
            <Field label="Top priorities for tomorrow">
              <textarea className="input min-h-[70px]" value={tomorrow} onChange={(event) => setTomorrow(event.target.value)} placeholder="Pick no more than three." />
            </Field>
            <button type="button" className="btn-primary w-full" onClick={() => void save()} disabled={busy}>
              {busy && <Spinner size={15} />} Save reflection
            </button>
          </div>
        )}
      </div>
      <div className="card p-4">
        <p className="mb-3 text-sm font-bold">Recent entries</p>
        {historyState.loading && !historyState.data ? (
          <LoadingList rows={4} />
        ) : (historyState.data?.items.length ?? 0) === 0 ? (
          <p className="muted text-sm">Your reflections will appear here.</p>
        ) : (
          <div className="space-y-1.5">
            {historyState.data?.items.map((item) => (
              <button
                key={item.entry_date}
                type="button"
                onClick={() => setEntryDate(item.entry_date)}
                className={cn(
                  "w-full rounded-xl border px-3 py-2 text-left transition",
                  item.entry_date === entryDate ? "border-[var(--primary)] bg-[var(--primary-soft)]" : "border-[var(--border)] hover:bg-[var(--card-soft)]",
                )}
              >
                <p className="text-xs font-semibold">{formatDate(item.entry_date, { weekday: "short", month: "short", day: "numeric" })}</p>
                <p className="muted mt-0.5 line-clamp-2 text-[11px]">{item.achievements || item.lessons || "No text yet"}</p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function NoteDetailModal({
  note,
  onClose,
  onEdit,
  onDelete,
  onTogglePin,
}: {
  note: Note;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={note.title}
      subtitle={`${note.category}${note.is_pinned ? " · Pinned" : ""}`}
      wide
      footer={
        <>
          <button type="button" className="btn-ghost text-rose-500" onClick={onDelete}>
            <Icon name="trash" size={14} /> Delete
          </button>
          <button type="button" className="btn-secondary" onClick={onTogglePin}>
            <Icon name="pin" size={14} /> {note.is_pinned ? "Unpin" : "Pin"}
          </button>
          <button type="button" className="btn-primary" onClick={onEdit}>
            <Icon name="edit" size={14} /> Edit
          </button>
        </>
      }
    >
      <div className="mb-3">
        <DetailRow label="Category">{note.category}</DetailRow>
        {note.tags.length > 0 && <DetailRow label="Tags">{note.tags.map((tag) => `#${tag}`).join(" ")}</DetailRow>}
        <DetailRow label="Updated">{formatDateTime(note.updated_at)}</DetailRow>
      </div>
      {note.content ? (
        <Markdown content={note.content} />
      ) : (
        <p className="muted text-sm">This note is empty.</p>
      )}
    </Modal>
  );
}

export function NotesPage() {
  const toast = useToast();
  const [tab, setTab] = useState<"notes" | "journal">("notes");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState<Note | "new" | null>(null);
  const [detailNote, setDetailNote] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState<Note | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const path = useMemo(() => `/notes${buildQuery({ search: debounced, category })}`, [debounced, category]);
  const { data, loading, error, reload } = useApi<{ items: Note[] }>(path);
  const notes = data?.items ?? [];

  const togglePin = async (note: Note) => {
    try {
      await api.post(`/notes/${note.id}/pin`);
      reload();
    } catch {
      toast.error("Could not update note");
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/notes/${deleting.id}`);
      toast.success("Note deleted");
      setDeleting(null);
      reload();
    } catch {
      toast.error("Could not delete note");
    }
  };

  return (
    <div>
      <PageHeader
        title="Notes & Journal"
        subtitle="Capture ideas, learnings and reflections"
        actions={
          tab === "notes" ? (
            <button type="button" className="btn-primary" onClick={() => setEditing("new")}>
              <Icon name="plus" size={16} /> <span className="hidden sm:inline">New note</span>
            </button>
          ) : undefined
        }
      />

      <Tabs
        items={[
          { value: "notes", label: "Notes", count: notes.length },
          { value: "journal", label: "Journal" },
        ]}
        value={tab}
        onChange={setTab}
        className="mb-4"
      />

      {tab === "journal" ? (
        <JournalTab />
      ) : (
        <div>
          <div className="mb-3 flex gap-2">
            <div className="relative flex-1">
              <Icon name="search" size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
              <input className="input pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search notes..." />
            </div>
            <select className="input w-auto" value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {NOTE_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </div>

          {loading && !data ? (
            <LoadingList rows={4} />
          ) : error && !data ? (
            <ErrorState message={error} onRetry={reload} />
          ) : notes.length === 0 ? (
            <EmptyState icon="notes" title="No notes yet" message="Save a learning, an idea or a useful link. Markdown supported." action={<button type="button" className="btn-primary" onClick={() => setEditing("new")}><Icon name="plus" size={16} /> Write a note</button>} />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {notes.map((note) => (
                <div key={note.id} className="card flex flex-col p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setDetailNote(note)}>
                      <p className="truncate text-sm font-bold">{note.title}</p>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button type="button" className={cn("icon-btn h-7 w-7", note.is_pinned && "text-amber-500")} onClick={() => void togglePin(note)} aria-label="Pin note">
                        <Icon name="pin" size={13} />
                      </button>
                      <button type="button" className="icon-btn h-7 w-7 hover:text-rose-500" onClick={() => setDeleting(note)} aria-label="Delete note">
                        <Icon name="trash" size={13} />
                      </button>
                    </div>
                  </div>
                  <button type="button" className="mt-1 line-clamp-4 flex-1 text-left text-xs leading-relaxed text-[var(--muted)]" onClick={() => setDetailNote(note)}>
                    {note.content || "Empty note"}
                  </button>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="chip">{note.category}</span>
                    {note.tags.slice(0, 3).map((tag) => <span key={tag} className="chip">#{tag}</span>)}
                  </div>
                  <p className="muted mt-2 text-[10px]">{formatDateTime(note.updated_at)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {editing && <NoteForm note={editing} onClose={() => setEditing(null)} onSaved={reload} />}
      {detailNote && (
        <NoteDetailModal
          note={detailNote}
          onClose={() => setDetailNote(null)}
          onEdit={() => { setDetailNote(null); setEditing(detailNote); }}
          onDelete={() => { setDetailNote(null); setDeleting(detailNote); }}
          onTogglePin={() => void togglePin(detailNote).then(() => setDetailNote(null))}
        />
      )}
      <ConfirmDialog open={Boolean(deleting)} title="Delete note?" message={`"${deleting?.title ?? ""}" will be removed permanently.`} onClose={() => setDeleting(null)} onConfirm={() => void remove()} />
    </div>
  );
}
