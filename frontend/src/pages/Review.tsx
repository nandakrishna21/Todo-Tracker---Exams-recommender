import { useState } from "react";
import { Icon } from "../components/Icon";
import {
  ErrorState,
  PageHeader,
  ProgressBar,
  StatCard,
  Tabs,
} from "../components/ui";
import type { ReviewData } from "../lib/types";
import { useApi } from "../lib/useApi";
import { minutesToHm } from "../lib/utils";

function Delta({ current, previous, suffix = "" }: { current: number; previous: number; suffix?: string }) {
  const diff = current - previous;
  if (!previous && !current) return null;
  const positive = diff >= 0;
  return (
    <span className={positive ? "text-emerald-500" : "text-rose-500"}>
      {positive ? "▲" : "▼"} {Math.abs(diff)}
      {suffix} vs last
    </span>
  );
}

export function ReviewPage() {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const { data, loading, error, reload } = useApi<ReviewData>(`/reviews/${period}`, [period]);

  if (loading && !data) {
    return (
      <div>
        <PageHeader title="Review" subtitle="Reflect, adjust, improve" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <div key={index} className="skeleton h-24" />)}
        </div>
        <div className="mt-4 skeleton h-64" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div>
        <PageHeader title="Review" subtitle="Reflect, adjust, improve" />
        <ErrorState message={error} onRetry={reload} />
      </div>
    );
  }

  if (!data) return null;

  return (
    <div>
      <PageHeader
        title="Review"
        subtitle={`${data.start} → ${data.end}`}
        actions={
          <div className="flex items-center gap-2">
            <Tabs
              items={[{ value: "week", label: "This week" }, { value: "month", label: "This month" }]}
              value={period}
              onChange={setPeriod}
              className="w-[200px] sm:w-[230px]"
            />
            <button type="button" className="icon-btn h-9 w-9 print:hidden" onClick={() => window.print()} aria-label="Print review">
              <Icon name="download" size={16} />
            </button>
          </div>
        }
      />

      <section className="card mb-4 border-l-4 p-4" style={{ borderLeftColor: "var(--primary)" }}>
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/10 text-[var(--primary)]">
            <Icon name="ai" size={16} />
          </span>
          <div>
            <p className="text-sm font-semibold">Vani's summary</p>
            <p className="muted mt-1 text-sm leading-relaxed">{data.summary}</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Tasks completed" value={data.tasks.completed} hint={`${data.tasks.completion_rate}% completion rate`} icon="tasks" tone="primary" />
        <StatCard label="Study time" value={minutesToHm(data.study.minutes)} hint={`${data.study.percent}% of ${minutesToHm(data.study.target_minutes)} target`} icon="clock" />
        <StatCard label="Habit consistency" value={`${data.habit_percent}%`} hint="across active habits" icon="habits" tone="success" />
        <StatCard label="Careers moves" value={data.career.applications + data.career.interviews} hint={`${data.career.applications} applied · ${data.career.interviews} interviews`} icon="career" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <p className="section-title mb-3">Compared with last {period}</p>
          <div className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span>Tasks completed</span>
              <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 font-semibold">
                {data.tasks.completed} <Delta current={data.tasks.completed} previous={data.previous.tasks_completed} />
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span>Study time</span>
              <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 font-semibold">
                {minutesToHm(data.study.minutes)} <Delta current={data.study.minutes} previous={data.previous.study_minutes} suffix="m" />
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span>Habit consistency</span>
              <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 font-semibold">
                {data.habit_percent}% <Delta current={data.habit_percent} previous={data.previous.habit_percent} suffix="%" />
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span>Overdue tasks now</span>
              <span className="font-semibold text-rose-500">{data.tasks.overdue}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span>Interview follow-ups due</span>
              <span className="font-semibold text-amber-500">{data.career.followups_due}</span>
            </div>
          </div>
        </section>

        <section className="card p-4">
          <p className="section-title mb-3">Highlights</p>
          <ul className="space-y-2">
            {data.highlights.map((highlight) => (
              <li key={highlight} className="flex items-start gap-2 text-sm">
                <Icon name="check-circle" size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                <span>{highlight}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card mt-4 p-4">
        <p className="section-title mb-3">Habit consistency</p>
        {data.habits.length === 0 ? (
          <p className="muted text-sm">Add a habit to see its consistency here.</p>
        ) : (
          <div className="space-y-3">
            {data.habits.map((habit) => (
              <div key={habit.id}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-semibold">{habit.name}</span>
                  <span className="muted">
                    {habit.completed}/{habit.eligible} · {habit.percent}% · streak {habit.current_streak} (best {habit.longest_streak})
                  </span>
                </div>
                <ProgressBar value={habit.percent} color={habit.percent >= 70 ? "#10b981" : habit.percent >= 40 ? "#f59e0b" : "#ef4444"} />
              </div>
            ))}
          </div>
        )}
      </section>

      {data.goals.length > 0 && (
        <section className="card mt-4 p-4">
          <p className="section-title mb-3">Active goals</p>
          <div className="space-y-3">
            {data.goals.map((goal) => (
              <div key={goal.id}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-semibold">{goal.title}</span>
                  <span className="muted">{goal.progress}%</span>
                </div>
                <ProgressBar value={goal.progress} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
