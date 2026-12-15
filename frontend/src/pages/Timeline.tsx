import { useEffect, useRef, useState } from "react";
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
  Spinner,
  Tabs,
} from "../components/ui";
import { useToast } from "../context/ToastContext";
import { api } from "../lib/api";
import type { TimelineChannel, TimelineEntry, TimelineList } from "../lib/types";
import { useApi } from "../lib/useApi";
import { cn, formatShortDate, todayISO } from "../lib/utils";

type Filter = "all" | "unread" | "saved";

function dateLabel(value: string | null): string {
  if (!value) return "Undated";
  const day = value.slice(0, 10);
  const today = todayISO();
  if (day === today) return "Today";
  const yesterday = new Date(`${today}T12:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  const pad = String(yesterday.getMonth() + 1).padStart(2, "0");
  const yesterdayKey = `${yesterday.getFullYear()}-${pad}-${String(yesterday.getDate()).padStart(2, "0")}`;
  if (day === yesterdayKey) return "Yesterday";
  return formatShortDate(day);
}

export function TimelinePage() {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);
  const { data, loading, error, reload } = useApi<TimelineList>(
    `/timeline?status=${filter}${query ? `&q=${encodeURIComponent(query)}` : ""}${channelFilter ? `&channel_id=${channelFilter}` : ""}`,
  );
  const channelsState = useApi<{ items: TimelineChannel[] }>("/timeline/channels");
  const [refreshing, setRefreshing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [followOpen, setFollowOpen] = useState(false);
  const [deleting, setDeleting] = useState<TimelineEntry | null>(null);
  const [pipelineEntry, setPipelineEntry] = useState<TimelineEntry | null>(null);
  const [detailEntry, setDetailEntry] = useState<TimelineEntry | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const autoRefreshed = useRef(false);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const channels = channelsState.data?.items ?? [];

  const silentRefresh = async () => {
    try {
      await api.post<{ added: number }>("/timeline/refresh", {});
      reload();
    } catch {
      /* silent auto-refresh */
    }
  };

  useEffect(() => {
    if (!channels.length) return;
    if (!autoRefreshed.current) {
      autoRefreshed.current = true;
      void silentRefresh();
    }
    // Re-check YouTube feeds every 15 minutes while this page is open,
    // so new uploads appear without a manual refresh (server caches 30 min).
    const timer = window.setInterval(() => void silentRefresh(), 15 * 60_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channels.length]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const result = await api.post<{ added: number }>("/timeline/refresh", {});
      const failures = (result as unknown as { channels?: { name: string; error?: string }[] }).channels?.filter(
        (channel) => channel.error,
      );
      if (result.added > 0) toast.success(`Added ${result.added} new update(s)`);
      else if (!failures?.length) toast.info("You are all caught up");
      if (failures?.length) toast.error(failures[0].error || "Some channels could not refresh");
      reload();
      channelsState.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not refresh timeline");
    } finally {
      setRefreshing(false);
    }
  };

  const updateEntry = async (entry: TimelineEntry, patch: Record<string, unknown>) => {
    try {
      await api.patch(`/timeline/${entry.id}`, patch);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update update");
    }
  };

  const convertToTask = async (entry: TimelineEntry) => {
    try {
      await api.post(`/timeline/${entry.id}/task`, { priority: "High" });
      toast.success("Added to your tasks");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create task");
    }
  };

  const saveJob = async (entry: TimelineEntry) => {
    try {
      await api.post(`/timeline/${entry.id}/job`, {});
      toast.success("Saved to Career");
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save job");
    }
  };

  const removeEntry = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/timeline/${deleting.id}`);
      toast.success("Removed from timeline");
      setDeleting(null);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove update");
    }
  };

  const unfollow = async (channel: TimelineChannel) => {
    try {
      await api.delete(`/timeline/channels/${channel.id}`);
      toast.success(`Unfollowed ${channel.name}`);
      channelsState.reload();
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not unfollow channel");
    }
  };

  const groups: { key: string; label: string; items: TimelineEntry[]; unread: number }[] = [];
  const groupIndex = new Map<string, number>();
  for (const entry of data?.items ?? []) {
    const key = entry.channel_id ? `ch-${entry.channel_id}` : "manual";
    const label = entry.channel_name || "My updates";
    const existingIndex = groupIndex.get(key);
    if (existingIndex === undefined) {
      groupIndex.set(key, groups.length);
      groups.push({ key, label, items: [entry], unread: entry.is_read ? 0 : 1 });
    } else {
      const group = groups[existingIndex];
      group.items.push(entry);
      if (!entry.is_read) group.unread += 1;
    }
  }

  const toggleGroup = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div>
      <PageHeader
        title="Timeline"
        subtitle="Job updates and announcements in one feed"
        actions={
          <div className="flex items-center gap-2">
            <button type="button" className="icon-btn h-9 w-9" onClick={() => void refresh()} disabled={refreshing} aria-label="Refresh timeline">
              {refreshing ? <Spinner size={16} /> : <Icon name="refresh" size={16} />}
            </button>
            <button type="button" className="icon-btn h-9 w-9" onClick={() => setFollowOpen(true)} aria-label="Follow channel">
              <Icon name="play" size={15} />
            </button>
            <button type="button" className="btn-primary" onClick={() => setAddOpen(true)}>
              <Icon name="plus" size={14} /> <span className="hidden sm:inline">Add update</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        }
      />

      {!online && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-300/50 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
          <Icon name="alert" size={14} /> You are offline — showing your saved timeline. Changes will sync when you reconnect.
        </div>
      )}

      {channels.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="muted text-[11px] font-semibold uppercase">Following</span>
          {channelFilter && (
            <button type="button" className="chip border-[var(--primary)] text-[var(--primary)]" onClick={() => setChannelFilter(null)}>
              All channels <Icon name="x" size={11} />
            </button>
          )}
          {channels.map((channel) => (
            <span
              key={channel.id}
              className={cn(
                "chip flex cursor-pointer items-center gap-1.5",
                channelFilter === channel.id && "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]",
              )}
              role="button"
              tabIndex={0}
              onClick={() => setChannelFilter((current) => (current === channel.id ? null : channel.id))}
              onKeyDown={(event) => {
                if (event.key === "Enter") setChannelFilter((current) => (current === channel.id ? null : channel.id));
              }}
              aria-label={`Show updates from ${channel.name}`}
            >
              <span className={cn("h-1.5 w-1.5 rounded-full", channel.is_active ? "bg-emerald-500" : "bg-[var(--muted)]")} />
              {channel.name}
              <button
                type="button"
                className="text-[var(--muted)] hover:text-rose-500"
                onClick={(event) => {
                  event.stopPropagation();
                  void unfollow(channel);
                }}
                aria-label={`Unfollow ${channel.name}`}
              >
                <Icon name="x" size={11} />
              </button>
            </span>
          ))}
          <button type="button" className="chip text-[var(--primary)]" onClick={() => setFollowOpen(true)}>
            <Icon name="plus" size={11} /> Add channel
          </button>
        </div>
      )}

      <div className="relative mb-3">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]">
          <Icon name="search" size={15} />
        </span>
        <input
          className="input pl-9 pr-9"
          data-search
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search updates…"
          aria-label="Search timeline"
        />
        {search && (
          <button type="button" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--text)]" onClick={() => setSearch("")} aria-label="Clear search">
            <Icon name="x" size={14} />
          </button>
        )}
      </div>

      <Tabs
        items={[
          { value: "all", label: "All" },
          { value: "unread", label: `Unread${data ? ` (${data.unread})` : ""}` },
          { value: "saved", label: `Saved${data ? ` (${data.saved})` : ""}` },
        ]}
        value={filter}
        onChange={setFilter}
        className="mb-4 w-full sm:w-[340px]"
      />

      {loading && !data ? (
        <LoadingList rows={5} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon="clock"
          title={query ? "No matching updates" : channelFilter ? "Nothing from this channel yet" : filter === "all" ? "Your timeline is empty" : "Nothing here yet"}
          message={
            query
              ? `No updates match “${query}”. Try a different keyword.`
              : channels.length
                ? "Tap refresh to pull the latest videos from the channels you follow, or add an update yourself."
                : "Follow a YouTube job-update channel or add a manual update to start your timeline."
          }
          action={
            !query && !channels.length ? (
              <button type="button" className="btn-primary" onClick={() => setFollowOpen(true)}>
                <Icon name="plus" size={14} /> Follow a channel
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.key}>
              <button
                type="button"
                className="mb-2 flex w-full items-center gap-2.5 text-left"
                onClick={() => toggleGroup(group.key)}
                aria-expanded={!collapsed.has(group.key)}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-rose-500/10 text-[11px] font-black text-rose-500">
                  {group.label.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{group.label}</span>
                  <span className="muted block text-[11px]">
                    {group.items.length} update{group.items.length === 1 ? "" : "s"}
                    {group.unread > 0 ? ` · ${group.unread} unread` : ""}
                  </span>
                </span>
                {group.unread > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                    {group.unread > 99 ? "99+" : group.unread}
                  </span>
                )}
                <Icon
                  name="chevron-down"
                  size={16}
                  className={cn("shrink-0 text-[var(--muted)] transition-transform", collapsed.has(group.key) && "-rotate-90")}
                />
              </button>
              {!collapsed.has(group.key) && (
              <ul className="space-y-2">
                {group.items.map((entry) => (
                  <li key={entry.id} className={cn("card p-3.5", !entry.is_read && "border-[var(--primary)]/40")}>
                    <div className="flex items-start gap-3">
                      <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full", entry.source === "youtube" ? "bg-rose-500/10 text-rose-500" : "bg-[var(--primary)]/10 text-[var(--primary)]")}>
                        <Icon name={entry.source === "youtube" ? "play" : "notes"} size={14} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setDetailEntry(entry)}>
                            <p className={cn("text-sm font-semibold leading-snug", entry.is_read && "text-[var(--muted)]")}>{entry.title}</p>
                          </button>
                          {entry.url && (
                            <a href={entry.url} target="_blank" rel="noreferrer" className="icon-btn h-7 w-7 shrink-0" aria-label="Open link">
                              <Icon name="external" size={13} />
                            </a>
                          )}
                        </div>
                        {entry.summary && <p className="muted mt-1 line-clamp-2 text-xs">{entry.summary}</p>}
                        <p className="muted mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-medium">
                          {entry.channel_name && <span>{entry.channel_name}</span>}
                          <span>{dateLabel(entry.published_at)}</span>
                          {entry.tags.map((tag) => (
                            <span key={tag} className="chip px-1.5 py-0 text-[10px]">#{tag}</span>
                          ))}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          <button type="button" className="chip" onClick={() => void updateEntry(entry, { is_saved: !entry.is_saved })}>
                            <Icon name="pin" size={11} /> {entry.is_saved ? "Saved" : "Save"}
                          </button>
                          <button type="button" className="chip" onClick={() => void updateEntry(entry, { is_read: !entry.is_read })}>
                            <Icon name="check" size={11} /> {entry.is_read ? "Unread" : "Read"}
                          </button>
                          <button type="button" className="chip" onClick={() => void convertToTask(entry)}>
                            <Icon name="plus" size={11} /> Add task
                          </button>
                          <button type="button" className="chip" onClick={() => void saveJob(entry)}>
                            <Icon name="career" size={11} /> Save job
                          </button>
                          <button type="button" className="chip text-[var(--primary)]" onClick={() => setPipelineEntry(entry)}>
                            <Icon name="arrow-right" size={11} /> Pipeline
                          </button>
                          <button type="button" className="chip text-rose-500" onClick={() => setDeleting(entry)}>
                            <Icon name="trash" size={11} /> Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              )}
            </section>
          ))}
        </div>
      )}

      {addOpen && (
        <AddUpdateModal
          onClose={() => setAddOpen(false)}
          onSaved={() => {
            setAddOpen(false);
            reload();
          }}
        />
      )}
      {followOpen && (
        <FollowChannelModal
          onClose={() => setFollowOpen(false)}
          onSaved={() => {
            setFollowOpen(false);
            channelsState.reload();
            void refresh();
          }}
        />
      )}
      {detailEntry && (
        <Modal
          open
          onClose={() => setDetailEntry(null)}
          title={detailEntry.title}
          subtitle={detailEntry.channel_name || (detailEntry.source === "youtube" ? "YouTube" : "Manual update")}
          wide
          footer={
            <>
              <button type="button" className="btn-ghost text-rose-500" onClick={() => { setDetailEntry(null); setDeleting(detailEntry); }}>
                <Icon name="trash" size={14} /> Delete
              </button>
              <button type="button" className="btn-secondary" onClick={() => { setDetailEntry(null); setPipelineEntry(detailEntry); }}>
                <Icon name="arrow-right" size={14} /> Pipeline
              </button>
              <button type="button" className="btn-primary" onClick={() => { void convertToTask(detailEntry); setDetailEntry(null); }}>
                <Icon name="plus" size={14} /> Add task
              </button>
            </>
          }
        >
          <div>
            <DetailRow label="Source">{detailEntry.source === "youtube" ? "YouTube" : "Manual"}</DetailRow>
            {detailEntry.channel_name && <DetailRow label="Channel">{detailEntry.channel_name}</DetailRow>}
            <DetailRow label="Published">{detailEntry.published_at ? dateLabel(detailEntry.published_at) : "—"}</DetailRow>
            <DetailRow label="Status">
              {detailEntry.is_read ? "Read" : "Unread"}{detailEntry.is_saved ? " · Saved" : ""}
            </DetailRow>
            {detailEntry.tags.length > 0 && (
              <DetailRow label="Tags">{detailEntry.tags.map((tag) => `#${tag}`).join(" ")}</DetailRow>
            )}
            {detailEntry.url && (
              <DetailRow label="Link">
                <a href={detailEntry.url} target="_blank" rel="noreferrer" className="break-all text-[var(--primary)] hover:underline">
                  {detailEntry.url}
                </a>
              </DetailRow>
            )}
          </div>
          {detailEntry.summary ? (
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{detailEntry.summary}</p>
          ) : (
            <p className="muted mt-3 text-sm">No summary saved for this update.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <button type="button" className="chip" onClick={() => void updateEntry(detailEntry, { is_saved: !detailEntry.is_saved })}>
              <Icon name="pin" size={11} /> {detailEntry.is_saved ? "Saved" : "Save"}
            </button>
            <button type="button" className="chip" onClick={() => void updateEntry(detailEntry, { is_read: !detailEntry.is_read })}>
              <Icon name="check" size={11} /> {detailEntry.is_read ? "Mark unread" : "Mark read"}
            </button>
            <button type="button" className="chip" onClick={() => { void saveJob(detailEntry); setDetailEntry(null); }}>
              <Icon name="career" size={11} /> Save job
            </button>
          </div>
        </Modal>
      )}
      {pipelineEntry && (
        <PipelineModal
          entry={pipelineEntry}
          onClose={() => setPipelineEntry(null)}
          onSaved={() => {
            setPipelineEntry(null);
            reload();
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove update?"
        message={`"${deleting?.title ?? ""}" will be removed from your timeline.`}
        onClose={() => setDeleting(null)}
        onConfirm={() => void removeEntry()}
      />
    </div>
  );
}

function PipelineModal({
  entry,
  onClose,
  onSaved,
}: {
  entry: TimelineEntry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [company, setCompany] = useState(entry.channel_name || "");
  const [jobTitle, setJobTitle] = useState(entry.title);
  const [applyBy, setApplyBy] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await api.post(`/timeline/${entry.id}/pipeline`, {
        company: company.trim(),
        job_title: jobTitle.trim(),
        apply_by: applyBy || null,
      });
      toast.success("Pipeline created — job, task and reminder added");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create pipeline");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Start application pipeline"
      subtitle="Creates a job in Career, an Apply task, and a reminder the day before the deadline."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={saving} onClick={() => void submit()}>
            {saving ? <Spinner size={14} /> : <Icon name="arrow-right" size={14} />} Create pipeline
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Company / organisation">
          <input className="input" value={company} onChange={(event) => setCompany(event.target.value)} placeholder="SSC, IBPS, Acme…" />
        </Field>
        <Field label="Role / post">
          <input className="input" value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} />
        </Field>
        <Field label="Apply by (optional)">
          <input type="date" className="input" value={applyBy} onChange={(event) => setApplyBy(event.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function AddUpdateModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [summary, setSummary] = useState("");
  const [publishedAt, setPublishedAt] = useState(todayISO());
  const [tags, setTags] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try {
      await api.post("/timeline", {
        title: title.trim(),
        url: url.trim(),
        summary: summary.trim(),
        published_at: publishedAt || null,
        tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      });
      toast.success("Update added");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add update");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Add timeline update"
      subtitle="Paste an announcement, link or note you want to remember."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={saving || !title.trim()} onClick={() => void submit()}>
            {saving ? <Spinner size={14} /> : <Icon name="check" size={14} />} Add update
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Title">
          <input className="input" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="SSC CGL notification released" />
        </Field>
        <Field label="Link (optional)">
          <input className="input" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." />
        </Field>
        <Field label="Note (optional)">
          <textarea className="input min-h-[80px]" value={summary} onChange={(event) => setSummary(event.target.value)} placeholder="Application window, last date, key details..." />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input type="date" className="input" value={publishedAt} onChange={(event) => setPublishedAt(event.target.value)} />
          </Field>
          <Field label="Tags">
            <input className="input" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="ssc, notification" />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function FollowChannelModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [channel, setChannel] = useState("");
  const [name, setName] = useState("");
  const [filterMode, setFilterMode] = useState<"keywords" | "all">("keywords");
  const [keywords, setKeywords] = useState("job, vacancy, notification, result, admit card, syllabus, recruitment, exam");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!channel.trim()) return;
    setSaving(true);
    try {
      await api.post("/timeline/channels", {
        channel: channel.trim(),
        name: name.trim(),
        filter_mode: filterMode,
        keywords: keywords.split(",").map((keyword) => keyword.trim()).filter(Boolean),
      });
      toast.success("Channel followed");
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not follow channel");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Follow a YouTube channel"
      subtitle="Paste a channel link or @handle. New matching videos appear in your timeline."
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={saving || !channel.trim()} onClick={() => void submit()}>
            {saving ? <Spinner size={14} /> : <Icon name="plus" size={14} />} Follow
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Channel URL or @handle">
          <input className="input" value={channel} onChange={(event) => setChannel(event.target.value)} placeholder="https://youtube.com/@channel or @handle" />
        </Field>
        <Field label="Display name (optional)">
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} placeholder="SSC Job Updates" />
        </Field>
        <Field label="Which videos should appear?">
          <select className="input" value={filterMode} onChange={(event) => setFilterMode(event.target.value as "keywords" | "all")}>
            <option value="keywords">Only matching keywords</option>
            <option value="all">Every new video</option>
          </select>
        </Field>
        {filterMode === "keywords" && (
          <>
            <div>
              <p className="muted mb-1.5 text-[11px] font-semibold uppercase">Presets</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Govt exams (SSC/UPSC)", keywords: "ssc, upsc, notification, vacancy, admit card, result" },
                  { label: "Banking", keywords: "bank, ibps, sbi, rrb, clerk, po" },
                  { label: "IT jobs", keywords: "hiring, job, developer, software, apply" },
                  { label: "Teaching", keywords: "teacher, tet, ctet, vacancy" },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="chip"
                    onClick={() => setKeywords(preset.keywords)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <Field label="Keywords" hint="Comma separated. Matching is case-insensitive on video titles.">
              <textarea className="input min-h-[70px]" value={keywords} onChange={(event) => setKeywords(event.target.value)} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}
