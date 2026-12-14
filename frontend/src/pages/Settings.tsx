import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import {
  ConfirmDialog,
  Field,
  PageHeader,
  Spinner,
  Toggle,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useTheme, type ThemeMode } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { api, downloadJson } from "../lib/api";
import { queueLength } from "../lib/offline";
import { disablePush, enablePush, pushSupported } from "../lib/push";
import { useInstallPrompt } from "../lib/useInstallPrompt";
import { cn, todayISO } from "../lib/utils";

const TIMEZONES = [
  "Asia/Kolkata",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
];

const AI_PROVIDERS = [
  { value: "auto", label: "Auto (best available)" },
  { value: "gemini", label: "Google Gemini" },
  { value: "openrouter", label: "OpenRouter" },
  { value: "ollama", label: "Ollama (local)" },
  { value: "disabled", label: "Disabled (rules only)" },
];

const REMINDER_LEADS = [0, 5, 10, 15, 30, 60];

export function SettingsPage() {
  const { user, preferences, updateUser, updatePreferences, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const { available, install, isStandalone } = useInstallPrompt();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [timezone, setTimezone] = useState(user?.timezone || "Asia/Kolkata");
  const [profileBusy, setProfileBusy] = useState(false);

  const [dailyTarget, setDailyTarget] = useState(String(preferences?.daily_study_target_minutes ?? 120));
  const [weeklyTarget, setWeeklyTarget] = useState(String(preferences?.weekly_study_target_minutes ?? 900));
  const [aiProvider, setAiProvider] = useState(preferences?.ai_provider || "auto");
  const [aiModel, setAiModel] = useState(preferences?.ai_model || "");
  const [targetsBusy, setTargetsBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [queued, setQueued] = useState(queueLength);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [feedUrl, setFeedUrl] = useState("");
  const [devices, setDevices] = useState<{ id: number; host: string; user_agent: string }[]>([]);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    const onQueue = () => setQueued(queueLength());
    window.addEventListener("lifeos:queue", onQueue);
    return () => window.removeEventListener("lifeos:queue", onQueue);
  }, []);

  const refreshPushAndFeed = async () => {
    try {
      const status = await api.get<{ subscribed: boolean; configured: boolean }>("/push/status", false);
      setPushSubscribed(status.subscribed);
    } catch {
      /* push unavailable */
    }
    try {
      const feed = await api.get<{ url: string }>("/calendar/feed-link", false);
      setFeedUrl(feed.url);
    } catch {
      /* feed unavailable */
    }
    try {
      const list = await api.get<{ items: { id: number; host: string; user_agent: string }[] }>(
        "/push/devices",
        false,
      );
      setDevices(list.items);
    } catch {
      setDevices([]);
    }
  };

  useEffect(() => {
    void refreshPushAndFeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const togglePush = async (value: boolean) => {
    if (!pushSupported()) {
      toast.error("This browser does not support push notifications.");
      return;
    }
    setPushBusy(true);
    try {
      if (value) {
        const result = await enablePush();
        if (result === "ok") {
          setPushSubscribed(true);
          toast.success("Push reminders enabled");
        } else if (result === "unconfigured") {
          toast.error("Push is not configured on the server yet.");
        } else if (result === "denied") {
          toast.info("Notification permission was not granted.");
        } else if (result === "unsupported") {
          toast.error("This browser does not support push notifications.");
        } else {
          toast.error("Could not enable push reminders.");
        }
      } else if (await disablePush()) {
        setPushSubscribed(false);
        toast.success("Push reminders disabled");
      } else {
        toast.error("Could not disable push reminders.");
      }
    } finally {
      setPushBusy(false);
    }
  };

  const copyFeed = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      toast.success("Calendar feed link copied");
    } catch {
      toast.error("Could not copy the feed link");
    }
  };

  const deviceLabel = (ua: string) => {
    if (/iPhone|iPad/i.test(ua)) return "iPhone / iPad";
    if (/Android/i.test(ua)) return "Android";
    if (/Windows/i.test(ua)) return "Windows";
    if (/Macintosh/i.test(ua)) return "Mac";
    if (/Linux/i.test(ua)) return "Linux";
    return ua ? "This device" : "Unknown device";
  };

  const revokeDevice = async (id: number) => {
    try {
      await api.delete(`/push/devices/${id}`);
      setDevices((current) => current.filter((device) => device.id !== id));
      toast.success("Device disconnected from push");
    } catch {
      toast.error("Could not revoke device");
    }
  };

  const importFile = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      let tasks: Record<string, unknown>[] = [];
      let habits: Record<string, unknown>[] = [];
      if (file.name.toLowerCase().endsWith(".csv")) {
        const lines = text.split(/\r?\n/).filter((line) => line.trim());
        const [header, ...rows] = lines;
        const columns = header.split(",").map((column) => column.trim().toLowerCase());
        tasks = rows.map((line) => {
          const values = line.split(",");
          const row: Record<string, string> = {};
          columns.forEach((column, index) => {
            row[column] = (values[index] ?? "").trim();
          });
          return row;
        });
      } else {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        const payload = (parsed.data as Record<string, unknown> | undefined) ?? parsed;
        tasks = (payload.tasks as Record<string, unknown>[]) ?? [];
        habits = (payload.habits as Record<string, unknown>[]) ?? [];
      }
      const result = await api.post<{
        created_tasks: number;
        created_habits: number;
        skipped_tasks: number;
        skipped_habits: number;
      }>("/settings/import", { tasks, habits });
      toast.success(
        `Imported ${result.created_tasks} task(s) and ${result.created_habits} habit(s)` +
          (result.skipped_tasks + result.skipped_habits
            ? ` (${result.skipped_tasks + result.skipped_habits} skipped)`
            : ""),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not import that file");
    } finally {
      setImporting(false);
    }
  };

  useEffect(() => {
    setFullName(user?.full_name || "");
    setTimezone(user?.timezone || "Asia/Kolkata");
  }, [user]);

  useEffect(() => {
    setDailyTarget(String(preferences?.daily_study_target_minutes ?? 120));
    setWeeklyTarget(String(preferences?.weekly_study_target_minutes ?? 900));
    setAiProvider(preferences?.ai_provider || "auto");
    setAiModel(preferences?.ai_model || "");
  }, [preferences]);

  const saveProfile = async () => {
    if (!fullName.trim()) {
      toast.error("Name cannot be empty");
      return;
    }
    setProfileBusy(true);
    try {
      await updateUser({ full_name: fullName.trim(), timezone });
      toast.success("Profile updated");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update profile");
    } finally {
      setProfileBusy(false);
    }
  };

  const saveTargets = async () => {
    setTargetsBusy(true);
    try {
      await updatePreferences({
        daily_study_target_minutes: Math.max(0, Number(dailyTarget) || 0),
        weekly_study_target_minutes: Math.max(0, Number(weeklyTarget) || 0),
      });
      toast.success("Study targets saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save targets");
    } finally {
      setTargetsBusy(false);
    }
  };

  const saveAI = async () => {
    setAiBusy(true);
    try {
      await updatePreferences({ ai_provider: aiProvider, ai_model: aiModel });
      toast.success("AI preferences saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save AI preferences");
    } finally {
      setAiBusy(false);
    }
  };

  const changeTheme = async (mode: ThemeMode) => {
    setTheme(mode);
    try {
      await updatePreferences({ theme: mode });
    } catch {
      toast.error("Theme saved locally only");
    }
  };

  const toggleNotifications = async (value: boolean) => {
    try {
      await updatePreferences({ notifications_enabled: value });
    } catch {
      toast.error("Could not update notifications");
    }
  };

  const toggleBrowserNotifications = async (value: boolean) => {
    if (value) {
      if (!("Notification" in window)) {
        toast.error("This browser does not support notifications.");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast.info("Browser notification permission was not granted.");
        return;
      }
    }
    try {
      await updatePreferences({ browser_notifications_enabled: value });
      toast.success(value ? "Browser notifications enabled" : "Browser notifications disabled");
    } catch {
      toast.error("Could not update notifications");
    }
  };

  const setLead = async (value: number) => {
    try {
      await updatePreferences({ reminder_lead_minutes: value });
    } catch {
      toast.error("Could not update reminder timing");
    }
  };

  const changePassword = async () => {
    if (!currentPassword || !newPassword) {
      toast.error("Fill in both password fields");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    if (newPassword.length < 8 || /^\d+$/.test(newPassword) || /^[A-Za-z]+$/.test(newPassword)) {
      toast.error("Password needs 8+ characters with letters and numbers");
      return;
    }
    setPasswordBusy(true);
    try {
      await api.post("/auth/change-password", { current_password: currentPassword, new_password: newPassword });
      toast.success("Password changed");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change password");
    } finally {
      setPasswordBusy(false);
    }
  };

  const exportData = async () => {
    setExporting(true);
    try {
      const data = await api.get<unknown>("/settings/export", false);
      downloadJson(`lifeos-export-${todayISO()}.json`, data);
      toast.success("Export downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not export data");
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    if (!deletePassword) {
      toast.error("Enter your password to confirm");
      return;
    }
    setDeleteBusy(true);
    try {
      await api.delete("/settings/account", { password: deletePassword });
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete account");
    } finally {
      setDeleteBusy(false);
    }
  };

  const installApp = async () => {
    const outcome = await install();
    if (outcome === "accepted") toast.success("LifeOS installed");
    else if (outcome === "dismissed") toast.info("Installation dismissed");
    else toast.info("Use your browser menu → Install app to add LifeOS.");
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Settings" subtitle="Make LifeOS fit the way you work" />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Icon name="user" size={17} className="text-[var(--primary)]" />
            <p className="section-title">Profile</p>
          </div>
          <div className="space-y-3">
            <Field label="Full name">
              <input className="input" value={fullName} onChange={(event) => setFullName(event.target.value)} />
            </Field>
            <Field label="Email">
              <input className="input opacity-70" value={user?.email || ""} disabled />
            </Field>
            <Field label="Timezone">
              <select className="input" value={timezone} onChange={(event) => setTimezone(event.target.value)}>
                {[...new Set([timezone, ...TIMEZONES])].map((zone) => <option key={zone}>{zone}</option>)}
              </select>
            </Field>
            <button type="button" className="btn-primary w-full" onClick={() => void saveProfile()} disabled={profileBusy}>
              {profileBusy && <Spinner size={15} />} Save profile
            </button>
          </div>
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Icon name={theme === "dark" ? "moon" : "sun"} size={17} className="text-[var(--primary)]" />
            <p className="section-title">Appearance</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {([
              { value: "light", label: "Light", icon: "sun" },
              { value: "dark", label: "Dark", icon: "moon" },
              { value: "system", label: "System", icon: "settings" },
            ] as { value: ThemeMode; label: string; icon: string }[]).map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => void changeTheme(option.value)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-2xl border p-3 text-xs font-semibold transition",
                  theme === option.value
                    ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                    : "border-[var(--border)] hover:bg-[var(--card-soft)]",
                )}
              >
                <Icon name={option.icon} size={20} />
                {option.label}
              </button>
            ))}
          </div>

          <div className="mt-5 mb-3 flex items-center gap-2">
            <Icon name="clock" size={17} className="text-[var(--primary)]" />
            <p className="section-title">Study targets</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Daily minutes">
              <input type="number" min={0} className="input" value={dailyTarget} onChange={(event) => setDailyTarget(event.target.value)} />
            </Field>
            <Field label="Weekly minutes">
              <input type="number" min={0} className="input" value={weeklyTarget} onChange={(event) => setWeeklyTarget(event.target.value)} />
            </Field>
          </div>
          <button type="button" className="btn-secondary mt-3 w-full" onClick={() => void saveTargets()} disabled={targetsBusy}>
            {targetsBusy && <Spinner size={15} />} Save targets
          </button>
        </section>

        <section className="card p-4">
          <div className="mb-2 flex items-center gap-2">
            <Icon name="bell" size={17} className="text-[var(--primary)]" />
            <p className="section-title">Notifications</p>
          </div>
          <Toggle checked={preferences?.notifications_enabled ?? true} onChange={(value) => void toggleNotifications(value)} label="In-app reminders" description="Show a toast when a reminder is due." />
          <Toggle checked={preferences?.browser_notifications_enabled ?? false} onChange={(value) => void toggleBrowserNotifications(value)} label="Browser notifications" description="Requires permission from your browser." />
          <Toggle checked={pushSubscribed} onChange={(value) => void togglePush(value)} label={pushBusy ? "Push reminders…" : "Reminder push notifications"} description="Delivers due reminders even when the app is closed (requires install on mobile)." />
          <Field label="Remind me before" className="mt-2">
            <select className="input" value={preferences?.reminder_lead_minutes ?? 15} onChange={(event) => void setLead(Number(event.target.value))}>
              {REMINDER_LEADS.map((lead) => <option key={lead} value={lead}>{lead === 0 ? "At the time" : `${lead} minutes before`}</option>)}
            </select>
          </Field>
          {devices.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-xs font-semibold">Devices receiving push</p>
              <ul className="space-y-1.5">
                {devices.map((device) => (
                  <li key={device.id} className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-xs">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{deviceLabel(device.user_agent)}</span>
                      <span className="muted block truncate">{device.host}</span>
                    </span>
                    <button type="button" className="btn-secondary shrink-0 px-2 py-1 text-[11px] text-rose-500" onClick={() => void revokeDevice(device.id)}>
                      Revoke
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Icon name="ai" size={17} className="text-[var(--primary)]" />
            <p className="section-title">AI Coach</p>
          </div>
          <div className="space-y-3">
            <Field label="Provider">
              <select className="input" value={aiProvider} onChange={(event) => setAiProvider(event.target.value)}>
                {AI_PROVIDERS.map((provider) => <option key={provider.value} value={provider.value}>{provider.label}</option>)}
              </select>
            </Field>
            <Field label="Model override" hint="Leave blank to use the server default for the provider.">
              <input className="input" value={aiModel} onChange={(event) => setAiModel(event.target.value)} placeholder="e.g. gemini-3.8-flash" />
            </Field>
            <button type="button" className="btn-secondary w-full" onClick={() => void saveAI()} disabled={aiBusy}>
              {aiBusy && <Spinner size={15} />} Save AI preferences
            </button>
            <p className="muted text-[11px] leading-relaxed">
              Without an API key LifeOS falls back to a local rules-based coach. Proposed actions always require your confirmation.
            </p>
          </div>
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Icon name="download" size={17} className="text-[var(--primary)]" />
            <p className="section-title">App & data</p>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-[var(--border)] p-3">
            <div>
              <p className="text-sm font-semibold">{isStandalone ? "LifeOS is installed" : "Install LifeOS"}</p>
              <p className="muted text-xs">{isStandalone ? "Running as a standalone app." : "Add it to your home screen for offline access."}</p>
            </div>
            <button type="button" className="btn-secondary shrink-0 px-3 py-1.5 text-xs" onClick={() => void installApp()} disabled={isStandalone}>
              <Icon name="download" size={14} /> {isStandalone ? "Installed" : available ? "Install" : "How to"}
            </button>
          </div>
          <button type="button" className="btn-secondary mt-2 w-full" onClick={() => void exportData()} disabled={exporting}>
            {exporting ? <Spinner size={15} /> : <Icon name="download" size={15} />} Export all data as JSON
          </button>
          <label className="btn-secondary mt-2 flex w-full cursor-pointer items-center justify-center gap-2">
            {importing ? <Spinner size={15} /> : <Icon name="plus" size={15} />}
            {importing ? "Importing…" : "Import tasks & habits (JSON/CSV)"}
            <input
              type="file"
              accept=".json,.csv,application/json,text/csv"
              className="hidden"
              disabled={importing}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importFile(file);
                event.target.value = "";
              }}
            />
          </label>
          <p className="muted mt-1 text-[11px]">CSV for tasks: header <span className="font-mono">title,priority,category,due_date</span>. JSON must follow the export format.</p>
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-semibold">Calendar feed (ICS)</p>
            <div className="flex gap-2">
              <input className="input min-w-0 flex-1 text-xs" readOnly value={feedUrl} placeholder="Loading feed link…" aria-label="Calendar feed URL" />
              <button type="button" className="btn-secondary shrink-0 px-3 text-xs" onClick={() => void copyFeed()} disabled={!feedUrl}>
                Copy
              </button>
            </div>
            <p className="muted mt-1 text-[11px]">Subscribe in Google/Apple Calendar to see LifeOS tasks, exams and interviews.</p>
          </div>
          <div className="mt-2 flex items-center justify-between rounded-xl bg-[var(--card-soft)] px-3 py-2 text-xs">
            <span className="muted">Offline changes waiting</span>
            <span className="font-semibold">{queued}</span>
          </div>
          <p className="muted mt-2 text-[11px]">LifeOS v1.0 · Data stored on your own server.</p>
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Icon name="shield" size={17} className="text-[var(--primary)]" />
            <p className="section-title">Security</p>
          </div>
          <div className="space-y-3">
            <Field label="Current password">
              <input type="password" className="input" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="New password">
                <input type="password" className="input" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" />
              </Field>
              <Field label="Confirm password">
                <input type="password" className="input" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" />
              </Field>
            </div>
            <button type="button" className="btn-secondary w-full" onClick={() => void changePassword()} disabled={passwordBusy}>
              {passwordBusy && <Spinner size={15} />} Change password
            </button>
          </div>
          <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
            <button type="button" className="btn-secondary w-full" onClick={async () => { await logout(); navigate("/login", { replace: true }); }}>
              <Icon name="logout" size={15} /> Sign out
            </button>
            <button type="button" className="btn-ghost w-full text-rose-500" onClick={() => setDeleteOpen(true)}>
              <Icon name="trash" size={15} /> Delete account
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete your account?"
        message="This permanently removes your tasks, exams, applications, habits, notes and everything else. This cannot be undone."
        confirmLabel="Delete forever"
        loading={deleteBusy}
        onClose={() => { setDeleteOpen(false); setDeletePassword(""); }}
        onConfirm={() => void deleteAccount()}
      />
      {deleteOpen && (
        <div className="fixed inset-x-0 bottom-0 z-[80] flex justify-center px-4 pb-4 sm:hidden">
          <input
            type="password"
            className="input max-w-sm"
            placeholder="Enter password to confirm"
            value={deletePassword}
            onChange={(event) => setDeletePassword(event.target.value)}
          />
        </div>
      )}
      {deleteOpen && (
        <div className="pointer-events-none fixed inset-0 z-[79] hidden items-center justify-center sm:flex">
          <div className="pointer-events-auto w-full max-w-sm translate-y-20">
            <input
              type="password"
              className="input"
              placeholder="Enter password to confirm deletion"
              value={deletePassword}
              onChange={(event) => setDeletePassword(event.target.value)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
