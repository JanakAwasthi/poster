import { describe, expect, it } from "vitest";

import { safeNextPath } from "../safe-next-path";

describe("safeNextPath", () => {
  it("keeps ordinary site-relative paths", () => {
    expect(safeNextPath("/feed")).toBe("/feed");
    expect(safeNextPath("/create?category=jobs")).toBe("/create?category=jobs");
    expect(safeNextPath("/")).toBe("/");
    expect(safeNextPath("/messages/a5000000-0000-0000-0000-000000000000")).toBe(
      "/messages/a5000000-0000-0000-0000-000000000000",
    );
  });

  it("rejects values that could leave the site", () => {
    expect(safeNextPath("//evil.com")).toBeNull();
    expect(safeNextPath("/\\evil.com")).toBeNull();
    expect(safeNextPath("https://evil.com")).toBeNull();
    expect(safeNextPath("javascript:alert(1)")).toBeNull();
    expect(safeNextPath("feed")).toBeNull();
    expect(safeNextPath("")).toBeNull();
  });

  it("treats missing input as absent", () => {
    expect(safeNextPath(null)).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
  });
});
