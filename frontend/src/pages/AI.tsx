import { useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { Markdown } from "../components/Markdown";
import {
  EmptyState,
  ErrorState,
  LoadingList,
  PageHeader,
  Spinner,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import type {
  AIAction,
  AICheckin,
  AIConversation,
  AIConversationDetail,
  AgentRunResult,
  AIStatus,
  ChatResponse,
} from "../lib/types";
import { useApi } from "../lib/useApi";
import { useVoice } from "../lib/useVoice";
import { cn, formatDateTime } from "../lib/utils";

interface ChatMessage {
  role: string;
  content: string;
}

const defaultSuggestions = [
  "Plan my day and tell me what to focus on",
  "What should I study today?",
  "Help me clear my overdue tasks",
  "Review my week and hype me up",
];

function actionLabel(action: AIAction): string {
  const payload = action.payload || {};
  const title =
    (typeof payload.title === "string" && payload.title) ||
    (typeof payload.name === "string" && payload.name) ||
    (typeof payload.message === "string" && payload.message) ||
    "";
  const type = action.action_type.replace(/_/g, " ");
  return title ? `${type}: ${title}` : type;
}

export function AIPage() {
  const toast = useToast();
  const { user } = useAuth();
  const voice = useVoice();
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [briefing, setBriefing] = useState("");
  const [review, setReview] = useState("");
  const [insightBusy, setInsightBusy] = useState<"briefing" | "review" | null>(null);
  const [actionBusy, setActionBusy] = useState<number | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [checkin, setCheckin] = useState<AICheckin | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const endRef = useRef<HTMLDivElement>(null);

  const statusState = useApi<AIStatus>("/ai/status");
  const actionsState = useApi<{ items: AIAction[] }>("/ai/actions?status=proposed");
  const conversationsState = useApi<{ items: AIConversation[] }>("/ai/conversations");

  const status = statusState.data;
  const actions = actionsState.data?.items ?? [];
  const conversations = conversationsState.data?.items ?? [];
  const firstName = user?.full_name?.trim().split(/\s+/)[0] ?? "";

  useEffect(() => {
    let active = true;
    setCheckinBusy(true);
    api
      .post<AICheckin>("/ai/checkin")
      .then((data) => {
        if (active) {
          setCheckin(data);
          setSuggestions(data.suggestions ?? []);
        }
      })
      .catch(() => {
        /* a check-in is optional; chat still works */
      })
      .finally(() => {
        if (active) setCheckinBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const openConversation = async (id: number) => {
    setListOpen(false);
    setLoadingConversation(true);
    setConversationId(id);
    try {
      const detail = await api.get<AIConversationDetail>(`/ai/conversations/${id}`, false);
      setMessages(detail.messages.map((message) => ({ role: message.role, content: message.content })));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open conversation");
    } finally {
      setLoadingConversation(false);
    }
  };

  const newChat = () => {
    setConversationId(null);
    setMessages([]);
    setListOpen(false);
  };

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || sending) return;
    setInput("");
    setMessages((current) => [...current, { role: "user", content: message }]);
    setSending(true);
    try {
      const response = await api.post<ChatResponse>("/ai/chat", {
        message,
        conversation_id: conversationId,
      });
      setConversationId(response.conversation_id);
      setMessages((current) => [...current, { role: "assistant", content: response.reply }]);
      setSuggestions(response.suggestions ?? []);
      if (voice.autoSpeak) voice.speak(response.reply);
      conversationsState.reload();
      actionsState.reload();
      statusState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The coach could not respond");
      setMessages((current) => [
        ...current,
        { role: "assistant", content: "I couldn't reach the server just now. Please try again in a moment." },
      ]);
    } finally {
      setSending(false);
    }
  };

  const startListening = () => {
    if (voice.listening) {
      voice.stopListening();
      return;
    }
    const started = voice.listen(
      (text) => {
        setInput("");
        void send(text);
      },
      (partial) => setInput(partial),
    );
    if (!started) {
      toast.error("Voice input isn't available in this browser. Try Chrome on Android or desktop.");
    }
  };

  const runCheckin = async () => {
    setCheckinBusy(true);
    try {
      const data = await api.post<AICheckin>("/ai/checkin");
      setCheckin(data);
      setSuggestions(data.suggestions ?? []);
      if (voice.autoSpeak) voice.speak(data.message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not check in right now");
    } finally {
      setCheckinBusy(false);
    }
  };

  const act = async (action: AIAction, decision: "confirm" | "reject") => {
    setActionBusy(action.id);
    try {
      await api.post(`/ai/actions/${action.id}/${decision}`);
      toast.success(decision === "confirm" ? "Action applied" : "Action dismissed");
      actionsState.reload();
      statusState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update action");
    } finally {
      setActionBusy(null);
    }
  };

  const runAgent = async () => {
    setAgentBusy(true);
    try {
      const result = await api.post<AgentRunResult>("/ai/agent/run", {});
      if (result.count > 0) toast.success(`${result.count} proposal(s) ready for your review`);
      else if (result.skipped > 0) toast.info("Already checked recently — nothing new right now");
      else toast.info("Nothing needs your attention right now");
      actionsState.reload();
      statusState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not run the agent");
    } finally {
      setAgentBusy(false);
    }
  };

  const generate = async (kind: "briefing" | "review") => {
    setInsightBusy(kind);
    try {
      if (kind === "briefing") {
        const result = await api.post<{ briefing: string }>("/ai/briefing");
        setBriefing(result.briefing);
      } else {
        const result = await api.post<{ review: string }>("/ai/weekly-review");
        setReview(result.review);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate insight");
    } finally {
      setInsightBusy(null);
    }
  };

  const removeConversation = async (id: number) => {
    if (!window.confirm("Delete this conversation?")) return;
    try {
      await api.delete(`/ai/conversations/${id}`);
      if (conversationId === id) newChat();
      conversationsState.reload();
    } catch {
      toast.error("Could not delete conversation");
    }
  };

  const conversationList = (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Conversations</p>
        <button type="button" className="icon-btn h-8 w-8" onClick={newChat} aria-label="New chat">
          <Icon name="plus" size={16} />
        </button>
      </div>
      <div className="no-scrollbar flex-1 space-y-1 overflow-y-auto">
        {conversationsState.loading && !conversationsState.data ? (
          <LoadingList rows={3} />
        ) : conversations.length === 0 ? (
          <p className="muted px-1 py-3 text-xs">No conversations yet.</p>
        ) : (
          conversations.map((conversation) => (
            <div
              key={conversation.id}
              className={cn(
                "group flex items-center gap-1 rounded-xl px-2.5 py-2 transition",
                conversationId === conversation.id ? "bg-[var(--primary-soft)]" : "hover:bg-[var(--card-soft)]",
              )}
            >
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void openConversation(conversation.id)}>
                <p className="truncate text-xs font-medium">{conversation.title}</p>
                <p className="muted text-[10px]">{formatDateTime(conversation.updated_at)} · {conversation.message_count} msgs</p>
              </button>
              <button
                type="button"
                className="text-[var(--muted)] opacity-0 transition hover:text-rose-500 group-hover:opacity-100"
                onClick={() => void removeConversation(conversation.id)}
                aria-label="Delete conversation"
              >
                <Icon name="trash" size={13} />
              </button>
            </div>
          ))
        )}
      </div>
      <button type="button" className="btn-secondary mt-2 w-full py-1.5 text-xs" onClick={newChat}>
        <Icon name="plus" size={14} /> New conversation
      </button>
    </div>
  );

  return (
    <div>
      <PageHeader
        title="Vani"
        subtitle="Your AI friend — plans with you, listens and talks back"
        actions={
          <div className="flex items-center gap-1.5">
            <button type="button" className="icon-btn lg:hidden" onClick={() => setListOpen((value) => !value)} aria-label="Conversations">
              <Icon name="more" size={17} />
            </button>
            <button type="button" className="btn-primary" onClick={newChat}>
              <Icon name="plus" size={16} /> <span className="hidden sm:inline">New chat</span>
            </button>
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="chip chip-primary gap-1.5">
          <Icon name="ai" size={12} />
          {status?.provider === "rules" ? "Local coach" : status?.provider || "Coach"}
          {status?.model ? ` · ${status.model}` : ""}
        </span>
        {status?.fallback_available && <span className="chip">Fallback ready</span>}
        {status && status.pending_actions > 0 && (
          <span className="chip gap-1.5 text-amber-600 dark:text-amber-300">
            <Icon name="alert" size={12} /> {status.pending_actions} action(s) awaiting approval
          </span>
        )}
        <div className="ml-auto flex flex-wrap gap-1.5">
          <button
            type="button"
            className={cn(
              "btn-secondary px-2.5 py-1.5 text-xs",
              voice.autoSpeak && "bg-[var(--primary-soft)] text-[var(--primary)]",
            )}
            onClick={voice.toggleAutoSpeak}
            disabled={!voice.ttsSupported}
            title="Read replies aloud"
          >
            <Icon name={voice.autoSpeak ? "speaker" : "speaker-off"} size={13} />
            {voice.autoSpeak ? "Voice on" : "Voice off"}
          </button>
          {voice.speaking && (
            <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs" onClick={voice.stopSpeaking}>
              <Icon name="stop" size={13} /> Stop
            </button>
          )}
          <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs" disabled={checkinBusy} onClick={() => void runCheckin()}>
            {checkinBusy ? <Spinner size={13} /> : <Icon name="refresh" size={13} />} Check in
          </button>
          <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs" disabled={insightBusy !== null} onClick={() => void generate("briefing")}>
            {insightBusy === "briefing" ? <Spinner size={13} /> : <Icon name="sun" size={13} />} Brief me
          </button>
          <button type="button" className="btn-secondary px-2.5 py-1.5 text-xs" disabled={insightBusy !== null} onClick={() => void generate("review")}>
            {insightBusy === "review" ? <Spinner size={13} /> : <Icon name="analytics" size={13} />} Weekly review
          </button>
        </div>
      </div>

      {(briefing || review) && (
        <div className="mb-3 grid gap-3 lg:grid-cols-2">
          {briefing && (
            <div className="card p-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-bold">Daily briefing</p>
                <button type="button" onClick={() => setBriefing("")} className="text-[var(--muted)] hover:text-[var(--text)]" aria-label="Dismiss briefing"><Icon name="x" size={15} /></button>
              </div>
              <Markdown content={briefing} />
            </div>
          )}
          {review && (
            <div className="card p-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-bold">Weekly review</p>
                <button type="button" onClick={() => setReview("")} className="text-[var(--muted)] hover:text-[var(--text)]" aria-label="Dismiss review"><Icon name="x" size={15} /></button>
              </div>
              <Markdown content={review} />
            </div>
          )}
        </div>
      )}

      <div className="card mb-3 p-3.5">
        <div className="flex flex-wrap items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]">
            <Icon name="shield" size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Autonomous agent</p>
            <p className="muted mt-0.5 text-xs">
              Vani watches overdue tasks, exam countdowns, interview follow-ups and habit check-ins, then proposes actions for your approval. Nothing changes until you confirm.
            </p>
          </div>
          <button type="button" className="btn-secondary text-xs" disabled={agentBusy} onClick={() => void runAgent()}>
            {agentBusy ? <Spinner size={13} /> : <Icon name="refresh" size={13} />} Run agent check
          </button>
        </div>
      </div>

      {actions.length > 0 && (
        <div className="card mb-3 border-amber-300/50 p-3.5">
          <div className="mb-2 flex items-center gap-2">
            <Icon name="shield" size={16} className="text-amber-500" />
            <p className="text-sm font-semibold">Proposed actions — confirm before anything changes</p>
          </div>
          <div className="space-y-1.5">
            {actions.map((action) => (
              <div key={action.id} className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-2.5 py-2">
                <Icon name="ai" size={14} className="shrink-0 text-[var(--primary)]" />
                <p className="min-w-0 flex-1 truncate text-xs">{actionLabel(action)}</p>
                <button type="button" className="btn-primary px-2 py-1 text-[11px]" disabled={actionBusy === action.id} onClick={() => void act(action, "confirm")}>Confirm</button>
                <button type="button" className="btn-ghost px-2 py-1 text-[11px]" disabled={actionBusy === action.id} onClick={() => void act(action, "reject")}>Dismiss</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        {listOpen && (
          <div className="card fixed inset-x-4 bottom-24 z-40 max-h-[60vh] overflow-y-auto p-3 shadow-soft lg:hidden">
            {conversationList}
          </div>
        )}

        <aside className="card hidden h-[70vh] p-3 lg:block">{conversationList}</aside>

        <section className="card flex h-[70vh] flex-col overflow-hidden">
          <div className="no-scrollbar flex-1 space-y-3 overflow-y-auto p-4">
            {loadingConversation ? (
              <LoadingList rows={4} />
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center px-2 text-center">
                <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-3xl bg-[var(--primary-soft)] text-[var(--primary)]">
                  <Icon name="ai" size={26} />
                </span>
                <p className="text-base font-bold">
                  {firstName ? `Hey ${firstName}, I'm Vani` : "Hey, I'm Vani"}
                </p>
                <div className="muted mx-auto mt-1 max-w-md text-sm leading-relaxed">
                  {checkinBusy ? (
                    <Spinner size={16} className="mx-auto" />
                  ) : (
                    <Markdown
                      content={
                        checkin?.message ??
                        "I'm your AI friend here. Ask me anything, let me plan your day, or just talk. Turn on Voice and I'll read my replies aloud."
                      }
                    />
                  )}
                </div>
                <div className="mt-4 flex max-w-md flex-wrap justify-center gap-1.5">
                  {(suggestions.length ? suggestions : defaultSuggestions).map((suggestion) => (
                    <button key={suggestion} type="button" className="chip chip-primary px-3 py-1.5 text-left hover:opacity-80" onClick={() => void send(suggestion)}>
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message, index) => (
                <div key={index} className={cn("flex gap-2.5", message.role === "user" ? "justify-end" : "justify-start")}>
                  {message.role !== "user" && (
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]">
                      <Icon name="ai" size={14} />
                    </span>
                  )}
                  <div
                    className={cn(
                      "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm",
                      message.role === "user"
                        ? "bg-[var(--primary)] text-white"
                        : "bg-[var(--card-soft)]",
                    )}
                  >
                    {message.role === "user" ? (
                      <p className="whitespace-pre-wrap leading-relaxed">{message.content}</p>
                    ) : (
                      <Markdown content={message.content} />
                    )}
                  </div>
                  {message.role !== "user" && voice.ttsSupported && (
                    <button
                      type="button"
                      className="mt-1 self-start text-[var(--muted)] transition hover:text-[var(--primary)]"
                      onClick={() => voice.speak(message.content)}
                      aria-label="Read this reply aloud"
                    >
                      <Icon name="speaker" size={14} />
                    </button>
                  )}
                </div>
              ))
            )}
            {sending && (
              <div className="flex gap-2.5">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]">
                  <Icon name="ai" size={14} />
                </span>
                <div className="flex items-center gap-1.5 rounded-2xl bg-[var(--card-soft)] px-4 py-3">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted)]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted)] [animation-delay:120ms]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted)] [animation-delay:240ms]" />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {messages.length > 0 && suggestions.length > 0 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-t border-[var(--border)] px-3 py-2">
              {suggestions.slice(0, 3).map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="chip chip-primary shrink-0 px-3 py-1 text-[11px] hover:opacity-80"
                  onClick={() => void send(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          <div className="border-t border-[var(--border)] p-3">
            <div className="flex items-end gap-2">
              <textarea
                className="input max-h-32 min-h-[44px] flex-1 resize-none py-2.5"
                rows={1}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send(input);
                  }
                }}
                placeholder={voice.listening ? "Listening..." : "Ask Vani anything..."}
                disabled={sending}
              />
              <button
                type="button"
                className={cn(
                  "icon-btn h-11 w-11 shrink-0",
                  voice.listening && "bg-rose-500/10 text-rose-500",
                )}
                onClick={startListening}
                disabled={!voice.sttSupported || sending}
                aria-label={voice.listening ? "Stop listening" : "Speak to Vani"}
                title={voice.sttSupported ? "Speak to Vani" : "Voice input not supported in this browser"}
              >
                <Icon name={voice.listening ? "mic-off" : "mic"} size={18} />
              </button>
              <button type="button" className="btn-primary h-11 w-11 shrink-0 p-0" onClick={() => void send(input)} disabled={sending || !input.trim()} aria-label="Send message">
                {sending ? <Spinner size={17} /> : <Icon name="arrow-right" size={18} />}
              </button>
            </div>
            <p className="muted mt-1.5 text-center text-[10px]">
              Actions are only applied after you confirm. AI can make mistakes — verify important details.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
