import { describe, expect, it } from "vitest";
import { stripMarkdown } from "./useVoice";

describe("stripMarkdown", () => {
  it("removes headings, bullets and emphasis", () => {
    expect(stripMarkdown("## Plan\n- **Study** reasoning\n- Review `notes`")).toBe(
      "Plan Study reasoning Review notes",
    );
  });

  it("keeps link text and drops urls", () => {
    expect(stripMarkdown("See [the guide](https://example.com) now")).toBe("See the guide now");
  });

  it("collapses whitespace", () => {
    expect(stripMarkdown("Hello\n\n   world  ")).toBe("Hello world");
  });
});
