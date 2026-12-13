import { useState } from "react";
import { Icon } from "../components/Icon";
import { Donut, HorizontalBars, MiniBars, Sparkline } from "../components/charts";
import {
  EmptyState,
  ErrorState,
  LoadingList,
  PageHeader,
  ProgressBar,
  StatCard,
  Tabs,
} from "../components/ui";
import type { AnalyticsData } from "../lib/types";
import { useApi } from "../lib/useApi";
import { formatShortDate, minutesToHm, monthLabel } from "../lib/utils";

const colors = ["#6366f1", "#10b981", "#f59e0b", "#0ea5e9", "#ec4899", "#8b5cf6", "#ef4444"];

export function AnalyticsPage() {
  const [range, setRange] = useState("30");
  const { data, loading, error, reload } = useApi<AnalyticsData>(`/analytics?range=${range}`);

  if (loading && !data) {
    return (
      <div>
        <PageHeader title="Analytics" subtitle="Your progress, quantified" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <div key={index} className="skeleton h-24" />)}
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="skeleton h-64" />
          <div className="skeleton h-64" />
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div>
        <PageHeader title="Analytics" subtitle="Your progress, quantified" />
        <ErrorState message={error} onRetry={reload} />
      </div>
    );
  }

  if (!data) return null;
  const summary = data.summary;

  const cards = [
    { label: "Tasks completed", value: summary.tasks_completed, hint: `${summary.task_completion_rate}% completion rate`, icon: "tasks", tone: "primary" as const },
    { label: "Study time", value: minutesToHm(summary.study_minutes), hint: `${data.range} day window`, icon: "clock", tone: "default" as const },
    { label: "Habit consistency", value: `${summary.habit_consistency}%`, hint: "daily average", icon: "habits", tone: "success" as const },
    { label: "Applications", value: summary.applications, hint: `${summary.interviews} interviews`, icon: "career", tone: "default" as const },
    { label: "Mock tests", value: summary.mock_tests, hint: "recorded", icon: "analytics", tone: "default" as const },
    { label: "Goals", value: summary.goals, hint: "tracked", icon: "goals", tone: "default" as const },
  ];

  return (
    <div>
      <PageHeader
        title="Analytics"
        subtitle="Your progress, quantified"
        actions={
          <Tabs
            items={[{ value: "7", label: "7d" }, { value: "30", label: "30d" }, { value: "90", label: "90d" }]}
            value={range}
            onChange={setRange}
            className="w-[190px]"
          />
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map((card) => (
          <StatCard key={card.label} label={card.label} value={card.value} hint={card.hint} icon={card.icon} tone={card.tone} />
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="section-title">Productivity</p>
            <span className="muted text-xs">completed vs created</span>
          </div>
          <MiniBars
            data={data.productivity.map((day) => ({ label: day.date, value: day.completed }))}
            color="var(--primary)"
          />
          <div className="mt-2 flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--primary)]" /> Completed</span>
            <span className="muted">Total created: {summary.tasks_created}</span>
          </div>
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="section-title">Study hours</p>
            <span className="muted text-xs">{minutesToHm(summary.study_minutes)} total</span>
          </div>
          <MiniBars
            data={data.study_hours.map((day) => ({ label: day.date, value: day.minutes }))}
            color="#10b981"
            formatter={(value) => minutesToHm(value)}
          />
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="section-title">Habit consistency</p>
            <span className="muted text-xs">{summary.habit_consistency}% average</span>
          </div>
          <Sparkline
            values={data.habit_trend.map((day) => day.percent)}
            labels={data.habit_trend.map((day) => formatShortDate(day.date))}
            color="#10b981"
          />
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="section-title">Task distribution</p>
            <span className="muted text-xs">by status</span>
          </div>
          {data.task_distribution.length === 0 ? (
            <EmptyState icon="tasks" title="No tasks yet" />
          ) : (
            <Donut
              segments={data.task_distribution.map((item, index) => ({
                label: item.status,
                value: item.count,
                color: colors[index % colors.length],
              }))}
              center={<><span className="text-xl font-bold">{data.task_distribution.reduce((sum, item) => sum + item.count, 0)}</span><span className="muted text-[10px]">tasks</span></>}
            />
          )}
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="section-title">Applications</p>
            <span className="muted text-xs">last 6 months</span>
          </div>
          <MiniBars
            data={data.applications_monthly.map((item) => ({ label: monthLabel(item.month), value: item.count }))}
            color="#0ea5e9"
          />
        </section>

        <section className="card p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="section-title">Mock score trend</p>
            <span className="muted text-xs">{summary.mock_tests} tests</span>
          </div>
          {data.mock_trend.length === 0 ? (
            <EmptyState icon="analytics" title="No mock tests yet" message="Record a mock to see your score trajectory." />
          ) : (
            <>
              <Sparkline
                values={data.mock_trend.map((item) => item.percent)}
                labels={data.mock_trend.map((item) => formatShortDate(item.date))}
                color="#8b5cf6"
              />
              <div className="mt-2 flex justify-between text-[11px]">
                <span className="muted">Latest: {data.mock_trend[data.mock_trend.length - 1]?.percent ?? 0}%</span>
                <span className="muted">Accuracy: {data.mock_trend[data.mock_trend.length - 1]?.accuracy ?? 0}%</span>
              </div>
            </>
          )}
        </section>

        <section className="card p-4">
          <p className="section-title mb-3">Focus subjects</p>
          {data.focus_subjects.length === 0 ? (
            <p className="muted text-sm">Log study sessions with a subject to see where your time goes.</p>
          ) : (
            <HorizontalBars
              data={data.focus_subjects.map((item) => ({ label: item.subject, value: item.minutes }))}
              formatter={(value) => minutesToHm(value)}
            />
          )}
        </section>

        <section className="card p-4">
          <p className="section-title mb-3">Goal progress</p>
          {data.goals.length === 0 ? (
            <p className="muted text-sm">Set goals to track long-term progress.</p>
          ) : (
            <div className="space-y-3">
              {data.goals.map((goal) => (
                <div key={goal.id}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{goal.title}</span>
                    <span className="muted shrink-0">{goal.progress}%</span>
                  </div>
                  <ProgressBar value={goal.progress} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3">
        <Icon name="ai" size={16} className="shrink-0 text-[var(--primary)]" />
        <p className="muted text-xs">
          Want a written review? Ask the AI coach for a weekly summary based on these numbers.
        </p>
      </div>
    </div>
  );
}
