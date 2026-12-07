import { describe, expect, it } from "vitest";
import { formatDuration, providerName } from "./utils";

describe("utils", () => {
  it("formats durations", () => {
    expect(formatDuration(null)).toBe("Self-paced");
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(120)).toBe("2h");
    expect(formatDuration(135)).toBe("2h 15m");
  });
  it("maps provider slugs to display names", () => { expect(providerName("microsoft-learn")).toBe("Microsoft Learn"); expect(providerName("nptel")).toBe("NPTEL"); expect(providerName("new-site")).toBe("New Site"); });
});
