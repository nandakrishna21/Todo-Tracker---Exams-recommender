import { describe, expect, it } from "vitest";
import { isIOSUserAgent } from "./useInstallPrompt";

describe("isIOSUserAgent", () => {
  it("detects iPhone and iPad user agents", () => {
    expect(isIOSUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)")).toBe(true);
    expect(isIOSUserAgent("Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X)")).toBe(true);
  });

  it("detects iPod touch", () => {
    expect(isIOSUserAgent("Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)")).toBe(true);
  });

  it("ignores Android, Windows and desktop Safari", () => {
    expect(isIOSUserAgent("Mozilla/5.0 (Linux; Android 14; Pixel 8)")).toBe(false);
    expect(isIOSUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe(false);
    expect(isIOSUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)")).toBe(false);
  });
});
