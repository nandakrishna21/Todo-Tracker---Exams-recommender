import { cn } from "../lib/utils";

const COLORS: Record<string, string> = {
  completed: "bg-emerald-500",
  skipped: "bg-amber-400/70",
  missed: "bg-rose-400/50",
};

const LABELS: Record<string, string> = {
  completed: "Completed",
  skipped: "Skipped",
  missed: "Missed",
};

function shift(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

export function HabitHeatmap({
  start,
  end,
  statuses,
  onSelect,
  today,
}: {
  start: string;
  end: string;
  statuses: Record<string, string>;
  onSelect: (date: string) => void;
  today: string;
}) {
  const days: string[] = [];
  let cursor = start;
  while (cursor <= end && days.length < 800) {
    days.push(cursor);
    cursor = shift(cursor, 1);
  }
  const lead = new Date(`${start}T12:00:00`).getDay();

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <div
          className="grid grid-flow-col grid-rows-7 gap-1"
          style={{ gridAutoColumns: "13px", width: "max-content" }}
        >
          {Array.from({ length: lead }, (_, index) => (
            <span key={`lead-${index}`} className="aspect-square w-full rounded-[3px] opacity-0" aria-hidden />
          ))}
          {days.map((date) => {
            const status = statuses[date];
            const future = date > today;
            return (
              <button
                key={date}
                type="button"
                disabled={future}
                onClick={() => onSelect(date)}
                title={`${date}${status ? ` · ${LABELS[status] || status}` : " · no entry"}`}
                aria-label={`${date} ${status || "no entry"}`}
                className={cn(
                  "aspect-square w-full rounded-[3px] transition hover:ring-2 hover:ring-[var(--primary)]/50",
                  status ? COLORS[status] || "bg-[var(--muted)]/40" : "bg-[var(--card-soft)]",
                  future && "opacity-30",
                )}
              />
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-[10px] font-medium text-[var(--muted)]">
        {(["completed", "skipped", "missed"] as const).map((status) => (
          <span key={status} className="flex items-center gap-1">
            <span className={cn("h-2.5 w-2.5 rounded-[3px]", COLORS[status])} /> {LABELS[status]}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--card-soft)]" /> No entry
        </span>
        <span className="w-full sm:ml-auto sm:w-auto">Tap a day to update it</span>
      </div>
    </div>
  );
}
