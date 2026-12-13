import { describe, expect, it } from "vitest";
import {
  addDays,
  cn,
  formatDate,
  formatTime12,
  initials,
  isPast,
  minutesToHm,
  monthGrid,
  nextRecurrence,
  parseISODate,
  priorityClass,
  toISODate,
} from "./utils";

describe("utils", () => {
  it("cn joins truthy classes", () => {
    expect(cn("a", false, "b", null, undefined, "c")).toBe("a b c");
  });

  it("converts dates to ISO without timezone drift", () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(parseISODate("2026-01-05").getDate()).toBe(5);
  });

  it("adds days across month boundaries", () => {
    expect(addDays("2026-01-30", 3)).toBe("2026-02-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("formats short durations", () => {
    expect(minutesToHm(0)).toBe("0m");
    expect(minutesToHm(45)).toBe("45m");
    expect(minutesToHm(60)).toBe("1h");
    expect(minutesToHm(135)).toBe("2h 15m");
  });

  it("formats 24h clock strings as 12h", () => {
    expect(formatTime12("00:05")).toBe("12:05 AM");
    expect(formatTime12("13:30")).toBe("1:30 PM");
    expect(formatTime12("12:00")).toBe("12:00 PM");
  });

  it("computes initials from names", () => {
    expect(initials("Nanda Krishna")).toBe("NK");
    expect(initials("  ")).toBe("");
  });

  it("builds a 42-cell month grid", () => {
    const cells = monthGrid(2026, 0);
    expect(cells).toHaveLength(42);
    expect(cells.some((c) => c.date === "2026-01-01" && c.inMonth)).toBe(true);
  });

  it("reports past dates", () => {
    expect(isPast("2000-01-01")).toBe(true);
    expect(isPast("2999-01-01")).toBe(false);
    expect(isPast(null)).toBe(false);
    expect(isPast(undefined)).toBe(false);
  });

  it("maps priority and recurrence labels", () => {
    expect(priorityClass("Critical")).toContain("red");
    expect(priorityClass("Medium")).toContain("amber");
    expect(nextRecurrence("daily")).toBe("Repeats daily");
    expect(nextRecurrence("none")).toBe("One-time");
  });

  it("formats dates safely", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
  });
});
