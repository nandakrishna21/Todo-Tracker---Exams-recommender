import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { isOfflineError } from "../lib/api";
import { Icon, Logo } from "../components/Icon";
import { Field, Spinner } from "../components/ui";
import { cn } from "../lib/utils";

const highlights = [
  { icon: "tasks", title: "Plan and finish", text: "Tasks, reminders, routines and a daily focus list." },
  { icon: "exam", title: "Crack your exams", text: "Syllabus tracking, study timer and mock analysis." },
  { icon: "career", title: "Grow your career", text: "Applications, interviews and follow-ups in one place." },
  { icon: "analytics", title: "See real progress", text: "Streaks, study hours and weekly reviews." },
];

export function LoginPage() {
  const { user, loading, login, register } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner size={28} className="text-[var(--primary)]" />
      </div>
    );
  }

  if (user) return <Navigate to="/" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else {
        await register({ full_name: fullName.trim(), email: email.trim(), password });
      }
      navigate("/", { replace: true });
    } catch (err) {
      setError(
        isOfflineError(err)
          ? "You are offline. Connect to the internet to sign in. Your saved data stays on this device."
          : err instanceof Error
            ? err.message
            : "Could not sign in",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-indigo-500/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-violet-500/20 blur-3xl" />

      <button
        type="button"
        className="icon-btn absolute right-4 top-4 z-10"
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        aria-label="Toggle theme"
      >
        <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
      </button>

      <div className="relative mx-auto grid min-h-screen w-full max-w-6xl items-center gap-10 px-4 py-10 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
        <div className="hidden lg:block">
          <div className="mb-6 flex items-center gap-3">
            <Logo size={46} />
            <div>
              <p className="text-2xl font-extrabold tracking-tight">LifeOS</p>
              <p className="muted text-sm">Your personal command center</p>
            </div>
          </div>
          <h1 className="max-w-lg text-4xl font-extrabold leading-[1.1] tracking-tight">
            One calm place for your{" "}
            <span className="bg-gradient-to-r from-indigo-500 to-violet-500 bg-clip-text text-transparent">
              whole life
            </span>
            .
          </h1>
          <p className="muted mt-4 max-w-md text-base leading-relaxed">
            Government exam preparation, IT career applications, habits, routines, goals and
            notes — organised together, with an AI coach that asks before it acts.
          </p>
          <div className="mt-8 grid max-w-lg gap-3 sm:grid-cols-2">
            {highlights.map((item) => (
              <div key={item.title} className="card-soft flex gap-3 p-3.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                  <Icon name={item.icon} size={18} />
                </span>
                <div>
                  <p className="text-sm font-semibold">{item.title}</p>
                  <p className="muted mt-0.5 text-xs leading-relaxed">{item.text}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="muted mt-8 text-xs">
            Installable app · Works offline · Your data stays yours
          </p>
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="mb-5 flex items-center gap-2.5 lg:hidden">
            <Logo size={40} />
            <div>
              <p className="text-xl font-extrabold tracking-tight">LifeOS</p>
              <p className="muted text-xs">Your personal command center</p>
            </div>
          </div>

          <div className="card p-5 shadow-soft sm:p-7">
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-2xl bg-[var(--card-soft)] p-1">
              {(["login", "register"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => {
                    setMode(option);
                    setError("");
                  }}
                  className={cn(
                    "rounded-xl py-2 text-sm font-semibold transition",
                    mode === option
                      ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                      : "text-[var(--muted)]",
                  )}
                >
                  {option === "login" ? "Sign in" : "Create account"}
                </button>
              ))}
            </div>

            <h2 className="text-xl font-bold tracking-tight">
              {mode === "login" ? "Welcome back" : "Start your journey"}
            </h2>
            <p className="muted mt-1 text-sm">
              {mode === "login"
                ? "Pick up exactly where you left off."
                : "Your private LifeOS is ready in under a minute."}
            </p>

            <form onSubmit={submit} className="mt-5 space-y-3.5">
              {mode === "register" && (
                <Field label="Full name">
                  <input
                    className="input"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="Your name"
                    autoComplete="name"
                    required
                    minLength={1}
                  />
                </Field>
              )}
              <Field label="Email">
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </Field>
              <Field
                label="Password"
                hint={mode === "register" ? "At least 8 characters with letters and numbers." : undefined}
              >
                <input
                  className="input"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={mode === "register" ? "Create a strong password" : "Your password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  required
                  minLength={mode === "register" ? 8 : undefined}
                />
              </Field>

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                  <Icon name="alert" size={15} className="mt-0.5 shrink-0" />
                  {error}
                </div>
              )}

              <button type="submit" className="btn-primary w-full py-2.5" disabled={busy}>
                {busy && <Spinner size={16} />}
                {mode === "login" ? "Sign in" : "Create my LifeOS"}
              </button>
            </form>

            <p className="muted mt-4 text-center text-[11px] leading-relaxed">
              By continuing you agree to keep your account credentials private. LifeOS stores your
              data on your own server.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
