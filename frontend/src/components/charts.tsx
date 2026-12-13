import { useId } from "react";
import { cn } from "../lib/utils";

interface Point {
  label: string;
  value: number;
}

export function MiniBars({
  data,
  height = 130,
  color = "var(--primary)",
  formatter,
}: {
  data: Point[];
  height?: number;
  color?: string;
  formatter?: (value: number) => string;
}) {
  const max = Math.max(1, ...data.map((item) => item.value));
  const step = Math.ceil(data.length / 8);
  return (
    <div>
      <div className="flex items-end gap-1" style={{ height }}>
        {data.map((item, index) => (
          <div key={`${item.label}-${index}`} className="group relative flex h-full flex-1 items-end">
            <div
              className="w-full rounded-t-md transition-all group-hover:opacity-80"
              style={{
                height: `${Math.max(item.value ? 4 : 1, (item.value / max) * 100)}%`,
                background: item.value ? color : "var(--border)",
                opacity: item.value ? 1 : 0.6,
              }}
              title={`${item.label}: ${formatter ? formatter(item.value) : item.value}`}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1">
        {data.map((item, index) => (
          <span key={`${item.label}-label-${index}`} className="muted flex-1 truncate text-center text-[9px]">
            {index % step === 0 ? item.label.slice(5) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

export function Sparkline({
  values,
  labels,
  height = 140,
  color = "var(--primary)",
  showArea = true,
}: {
  values: number[];
  labels?: string[];
  height?: number;
  color?: string;
  showArea?: boolean;
}) {
  const gradientId = useId().replace(/:/g, "");
  const width = 300;
  const pad = 6;
  const max = Math.max(1, ...values);
  const min = 0;
  const count = Math.max(1, values.length - 1);
  const points = values.map((value, index) => {
    const x = pad + (index / count) * (width - pad * 2);
    const y = height - pad - ((value - min) / (max - min)) * (height - pad * 2);
    return [x, y] as const;
  });
  const line = points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${points[points.length - 1]?.[0] ?? width},${height} L${points[0]?.[0] ?? 0},${height} Z`;
  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.3" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((fraction) => (
          <line
            key={fraction}
            x1={0}
            x2={width}
            y1={height * fraction}
            y2={height * fraction}
            stroke="var(--border)"
            strokeDasharray="3 5"
            strokeWidth="0.6"
          />
        ))}
        {showArea && <path d={area} fill={`url(#${gradientId})`} />}
        <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {points.length > 0 && (
          <circle cx={points[points.length - 1][0]} cy={points[points.length - 1][1]} r="3.2" fill={color} />
        )}
      </svg>
      {labels && labels.length > 0 && (
        <div className="muted mt-1 flex justify-between text-[10px]">
          <span>{labels[0]}</span>
          <span>{labels[Math.floor(labels.length / 2)]}</span>
          <span>{labels[labels.length - 1]}</span>
        </div>
      )}
    </div>
  );
}

interface Segment {
  label: string;
  value: number;
  color: string;
}

export function Donut({
  segments,
  size = 168,
  thickness = 20,
  center,
}: {
  segments: Segment[];
  size?: number;
  thickness?: number;
  center?: React.ReactNode;
}) {
  const total = segments.reduce((sum, item) => sum + item.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--card-soft)"
            strokeWidth={thickness}
          />
          {total > 0 &&
            segments.map((segment) => {
              const length = (segment.value / total) * circumference;
              const dash = `${Math.max(0, length - 3)} ${circumference}`;
              const element = (
                <circle
                  key={segment.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={thickness}
                  strokeLinecap="round"
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                />
              );
              offset += length;
              return element;
            })}
        </svg>
        {center && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>}
      </div>
      <div className="space-y-1.5">
        {segments.map((segment) => (
          <div key={segment.label} className="flex items-center gap-2 text-xs">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: segment.color }} />
            <span className="muted flex-1">{segment.label}</span>
            <span className="font-semibold">{segment.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HorizontalBars({
  data,
  color = "var(--primary)",
  formatter,
  className = "",
}: {
  data: { label: string; value: number }[];
  color?: string;
  formatter?: (value: number) => string;
  className?: string;
}) {
  const max = Math.max(1, ...data.map((item) => item.value));
  if (!data.length) return <p className="muted py-4 text-center text-sm">No data yet</p>;
  return (
    <div className={cn("space-y-3", className)}>
      {data.map((item) => (
        <div key={item.label}>
          <div className="mb-1 flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-medium">{item.label}</span>
            <span className="muted shrink-0">{formatter ? formatter(item.value) : item.value}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--card-soft)]">
            <div
              className="h-full rounded-full"
              style={{ width: `${Math.max(3, (item.value / max) * 100)}%`, background: color }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
