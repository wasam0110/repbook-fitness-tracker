import { describe, expect, it } from "vitest";
import {
  getNumericInputDisplayValue,
  parseNumericInputDraft,
} from "./numeric-input";

describe("controlled numeric input drafts", () => {
  it("keeps a cleared draft visually blank instead of replacing it with zero", () => {
    expect(getNumericInputDisplayValue(75, "")).toBe("");
  });

  it("commits an intentionally blank non-negative field as zero on save", () => {
    expect(parseNumericInputDraft("", 75)).toBe(0);
  });

  it("shows and commits a typed draft without changing untouched values", () => {
    expect(getNumericInputDisplayValue(75, "82.5")).toBe("82.5");
    expect(parseNumericInputDraft("82.5", 75)).toBe(82.5);
    expect(parseNumericInputDraft(undefined, 75)).toBe(75);
  });

  it("keeps the prior value for a non-numeric intermediate draft", () => {
    expect(getNumericInputDisplayValue(75, "-")).toBe("-");
    expect(parseNumericInputDraft("-", 75)).toBe(75);
  });
});
