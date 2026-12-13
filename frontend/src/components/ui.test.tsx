import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Badge, EmptyState, ProgressBar, Ring, StatCard } from "./ui";
import { Icon, Logo } from "./Icon";
import { MiniBars, Sparkline } from "./charts";

describe("UI primitives", () => {
  it("renders a badge", () => {
    render(<Badge>High</Badge>);
    expect(screen.getByText("High")).toBeInTheDocument();
  });

  it("clamps progress bar percentages", () => {
    const { container } = render(<ProgressBar value={140} />);
    const fill = container.querySelector('[style*="width"]') as HTMLElement;
    expect(fill.style.width).toBe("100%");
    const negative = render(<ProgressBar value={-20} />);
    expect((negative.container.querySelector('[style*="width"]') as HTMLElement).style.width).toBe("0%");
  });

  it("renders a ring with centered content", () => {
    render(<Ring value={50}>50%</Ring>);
    expect(screen.getByText("50%")).toBeInTheDocument();
  });

  it("renders stat cards", () => {
    render(<StatCard label="Tasks" value={7} icon="tasks" />);
    expect(screen.getByText("Tasks")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
  });

  it("renders empty states", () => {
    render(<EmptyState title="Nothing here" message="Add your first item" />);
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByText("Add your first item")).toBeInTheDocument();
  });

  it("renders icons and logo", () => {
    const { container } = render(
      <>
        <Icon name="tasks" size={20} />
        <Logo size={32} />
      </>,
    );
    expect(container.querySelectorAll("svg").length).toBeGreaterThan(0);
  });

  it("renders chart components", () => {
    const { container } = render(
      <>
        <MiniBars data={[{ label: "2026-01-01", value: 1 }, { label: "2026-01-02", value: 2 }]} />
        <Sparkline values={[3, 1, 4, 1, 5]} />
      </>,
    );
    expect(container.querySelectorAll("svg").length).toBeGreaterThanOrEqual(1);
  });
});
