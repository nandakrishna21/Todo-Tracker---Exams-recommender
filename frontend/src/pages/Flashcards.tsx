import { useState } from "react";
import { Icon } from "../components/Icon";
import {
  EmptyState,
  ErrorState,
  Field,
  LoadingList,
  Modal,
  PageHeader,
  Spinner,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { api } from "../lib/api";
import type { ExamTopic, Flashcard } from "../lib/types";
import { useApi } from "../lib/useApi";
import { cn } from "../lib/utils";

const GRADES = [
  { grade: 0, label: "Again", hint: "Repeat today", className: "bg-rose-500/10 text-rose-600 dark:text-rose-400" },
  { grade: 3, label: "Hard", hint: "Slow down", className: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  { grade: 4, label: "Good", hint: "On track", className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  { grade: 5, label: "Easy", hint: "Longer gap", className: "bg-[var(--primary)]/10 text-[var(--primary)]" },
];

export function FlashcardsPage() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi<{ items: Flashcard[]; due_count: number }>(
    "/flashcards?due=true",
  );
  const topicsState = useApi<{ items: ExamTopic[] }>("/exams/revision-queue");
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const dueCards = data?.items ?? [];

  const review = async (card: Flashcard, grade: number) => {
    setBusy(card.id);
    try {
      const updated = await api.post<Flashcard>(`/flashcards/${card.id}/review`, { grade });
      toast.success(
        grade < 3
          ? "Saved — repeat this one today"
          : `Next review in ${updated.interval_days} day(s)`,
      );
      setFlipped((current) => ({ ...current, [card.id]: false }));
      reload();
    } catch {
      toast.error("Could not save review");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Flashcards"
        subtitle="Spaced repetition for weak topics"
        actions={
          <button type="button" className="btn-primary" onClick={() => setAddOpen(true)}>
            <Icon name="plus" size={16} /> <span className="hidden sm:inline">New card</span>
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="chip chip-primary">{data?.due_count ?? 0} due today</span>
        <span className="muted">Tap a card to reveal the answer, then grade yourself honestly.</span>
      </div>

      {loading && !data ? (
        <LoadingList rows={4} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : dueCards.length === 0 ? (
        <EmptyState
          icon="brain"
          title="Nothing due right now"
          message="Cards you already know are scheduled for later. Add a card from a weak topic to keep recall sharp."
          action={
            <button type="button" className="btn-primary" onClick={() => setAddOpen(true)}>
              <Icon name="plus" size={14} /> Create a card
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {dueCards.map((card) => {
            const isFlipped = Boolean(flipped[card.id]);
            return (
              <section key={card.id} className="card p-4">
                <button
                  type="button"
                  className="block w-full text-left"
                  onClick={() => setFlipped((current) => ({ ...current, [card.id]: !current[card.id] }))}
                  aria-label={isFlipped ? "Show question" : "Show answer"}
                >
                  <p className="muted text-[10px] font-bold uppercase tracking-wide">
                    {isFlipped ? "Answer" : "Question"} · due {card.due_date}
                    {card.lapses > 0 ? ` · ${card.lapses} lapse(s)` : ""}
                  </p>
                  <p className="mt-2 min-h-[3.5rem] whitespace-pre-wrap text-[15px] font-semibold leading-relaxed">
                    {isFlipped ? card.back || "No answer saved yet." : card.front}
                  </p>
                  <p className="muted mt-1 text-[11px]">{isFlipped ? "Grade how well you knew it" : "Tap to reveal"}</p>
                </button>
                {isFlipped && (
                  <div className="mt-3 grid grid-cols-4 gap-1.5">
                    {GRADES.map((option) => (
                      <button
                        key={option.grade}
                        type="button"
                        disabled={busy === card.id}
                        onClick={() => void review(card, option.grade)}
                        className={cn("rounded-xl px-2 py-2 text-[11px] font-bold", option.className)}
                      >
                        {busy === card.id ? <Spinner size={12} /> : option.label}
                        <span className="block text-[9px] font-medium opacity-70">{option.hint}</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {topicsState.data && topicsState.data.items.length > 0 && (
        <p className="muted mt-4 text-center text-[11px]">
          Tip: cards are auto-scheduled — easy answers get longer gaps, lapses come back today.
        </p>
      )}

      {addOpen && (
        <AddCardModal
          onClose={() => setAddOpen(false)}
          onSaved={() => {
            setAddOpen(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

function AddCardModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!front.trim()) return;
    setSaving(true);
    try {
      await api.post("/flashcards", { front: front.trim(), back: back.trim() });
      toast.success("Flashcard created");
      onSaved();
    } catch {
      toast.error("Could not create flashcard");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="New flashcard"
      subtitle="One question per card works best."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={saving || !front.trim()} onClick={() => void submit()}>
            {saving ? <Spinner size={14} /> : <Icon name="check" size={14} />} Add card
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Question (front)">
          <textarea className="input min-h-[70px]" value={front} onChange={(event) => setFront(event.target.value)} placeholder="What is the formula for…?" />
        </Field>
        <Field label="Answer (back)">
          <textarea className="input min-h-[90px]" value={back} onChange={(event) => setBack(event.target.value)} placeholder="The answer, in your own words…" />
        </Field>
      </div>
    </Modal>
  );
}
