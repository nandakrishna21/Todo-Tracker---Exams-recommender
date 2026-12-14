import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HabitHeatmap } from "./HabitHeatmap";

describe("HabitHeatmap", () => {
  it("renders a cell per day and reports clicks", () => {
    const onSelect = vi.fn();
    render(
      <HabitHeatmap
        start="2026-12-01"
        end="2026-12-07"
        today="2026-12-14"
        statuses={{ "2026-12-02": "completed" }}
        onSelect={onSelect}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "2026-12-02 completed" }));
    expect(onSelect).toHaveBeenCalledWith("2026-12-02");

    expect(screen.getByRole("button", { name: "2026-12-07 no entry" })).toBeTruthy();
    expect(screen.getByText("Completed")).toBeTruthy();
    expect(screen.getByText("Missed")).toBeTruthy();
  });

  it("disables future days", () => {
    const onSelect = vi.fn();
    render(
      <HabitHeatmap
        start="2026-12-01"
        end="2026-12-07"
        today="2026-12-03"
        statuses={{}}
        onSelect={onSelect}
      />,
    );
    const future = screen.getByRole("button", { name: "2026-12-07 no entry" }) as HTMLButtonElement;
    expect(future.disabled).toBe(true);
    fireEvent.click(future);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
