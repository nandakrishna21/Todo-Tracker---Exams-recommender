export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export function todayISO(): string {
  const now = new Date();
  return toISODate(now);
}

export function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseISODate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function addDays(value: string | Date, days: number): string {
  const date = typeof value === "string" ? parseISODate(value) : new Date(value);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function formatDate(value?: string | null, options?: Intl.DateTimeFormatOptions): string {
  if (!value) return "—";
  const iso = value.length > 10 ? value.slice(0, 10) : value;
  const date = parseISODate(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(undefined, options ?? { month: "short", day: "numeric", year: "numeric" }).format(date);
}

export function formatShortDate(value?: string | null): string {
  return formatDate(value, { month: "short", day: "numeric" });
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatTime12(value?: string | null): string {
  if (!value) return "—";
  if (/^\d{2}:\d{2}$/.test(value)) {
    const [h, m] = value.split(":").map(Number);
    const suffix = h >= 12 ? "PM" : "AM";
    const hour = h % 12 === 0 ? 12 : h % 12;
    return `${hour}:${`${m}`.padStart(2, "0")} ${suffix}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);
}

export function minutesToHm(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes || 0));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  if (!hours) return `${rest}m`;
  if (!rest) return `${hours}h`;
  return `${hours}h ${rest}m`;
}

export function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

export function monthKey(value: string | Date): string {
  const date = typeof value === "string" ? parseISODate(value) : value;
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, "0")}`;
}

export function monthLabel(value: string): string {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit" }).format(
    new Date(year, (month || 1) - 1, 1),
  );
}

export function monthGrid(year: number, month: number): { date: string; inMonth: boolean }[] {
  const first = new Date(year, month, 1);
  const startOffset = first.getDay();
  const start = new Date(year, month, 1 - startOffset);
  const cells: { date: string; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i += 1) {
    const current = new Date(start);
    current.setDate(start.getDate() + i);
    cells.push({ date: toISODate(current), inMonth: current.getMonth() === month });
  }
  return cells;
}

export function weekdayName(index: number): string {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][index] ?? "";
}

export function weekStart(value: string = todayISO()): string {
  const date = parseISODate(value);
  return addDays(value, -date.getDay());
}

export function greetingForHour(hour = new Date().getHours()): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function priorityClass(priority: string): string {
  switch (priority) {
    case "Critical":
      return "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300";
    case "High":
      return "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300";
    case "Medium":
      return "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300";
    default:
      return "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300";
  }
}

export function statusClass(status: string): string {
  switch (status) {
    case "Completed":
    case "Offer Received":
    case "completed":
    case "passed":
      return "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300";
    case "In Progress":
    case "Interviewing":
    case "Interview Scheduled":
      return "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300";
    case "Cancelled":
    case "Rejected":
    case "failed":
    case "withdrawn":
      return "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300";
    case "Deferred":
    case "scheduled":
      return "bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300";
    default:
      return "bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300";
  }
}

export function categoryColor(category: string): string {
  const palette = [
    "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
    "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
    "bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-300",
    "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
  ];
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) hash = (hash + category.charCodeAt(i)) % palette.length;
  return palette[hash];
}

export function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
}

export function durationBetween(start: string, end: string): number {
  return Math.max(0, timeToMinutes(end) - timeToMinutes(start));
}

export function isPast(value?: string | null): boolean {
  if (!value) return false;
  const date = new Date(value.length === 10 ? `${value}T23:59:59` : value);
  return !Number.isNaN(date.getTime()) && date.getTime() < Date.now() && value.slice(0, 10) < todayISO();
}

export function nextRecurrence(recurrence: string): string {
  switch (recurrence) {
    case "daily":
      return "Repeats daily";
    case "weekly":
      return "Repeats weekly";
    case "monthly":
      return "Repeats monthly";
    default:
      return "One-time";
  }
}
