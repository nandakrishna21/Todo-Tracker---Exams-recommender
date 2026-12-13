import { describe, expect, it, vi } from "vitest";
import { buildQuery, isOfflineError, OfflineError } from "./api";

describe("api helpers", () => {
  it("builds query strings and skips empty values", () => {
    expect(buildQuery({ a: 1, b: "x", c: undefined, d: null, e: false })).toBe("?a=1&b=x&e=false");
    expect(buildQuery({})).toBe("");
  });

  it("encodes query values", () => {
    expect(buildQuery({ q: "hello world" })).toBe("?q=hello+world");
    expect(buildQuery({ q: "a&b=c" })).toBe("?q=a%26b%3Dc");
  });

  it("detects offline errors", () => {
    expect(isOfflineError(new OfflineError("offline"))).toBe(true);
    expect(isOfflineError(new Error("boom"))).toBe(false);
  });
});
