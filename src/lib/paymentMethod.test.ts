import { describe, it, expect } from "vitest";
import { classifyMethod, isDrawerCash, cashDigitalBreakdown } from "./paymentMethod";

describe("classifyMethod", () => {
  it("treats empty/unknown/other as cash", () => {
    expect(classifyMethod(undefined)).toBe("cash");
    expect(classifyMethod("")).toBe("cash");
    expect(classifyMethod("Cash")).toBe("cash");
    expect(classifyMethod("Other")).toBe("cash");
  });

  it("classifies digital methods", () => {
    expect(classifyMethod("UPI")).toBe("digital");
    expect(classifyMethod("GPay")).toBe("digital");
    expect(classifyMethod("Card")).toBe("digital");
    expect(classifyMethod("Bank Transfer")).toBe("digital");
    expect(classifyMethod("GPay from MD")).toBe("digital");
  });

  it("classifies split", () => {
    expect(classifyMethod("Split")).toBe("split");
  });

  it("isDrawerCash is true only for cash", () => {
    expect(isDrawerCash("Cash")).toBe(true);
    expect(isDrawerCash("Card")).toBe(false);
    expect(isDrawerCash("Split")).toBe(false);
  });
});

describe("cashDigitalBreakdown", () => {
  it("routes cash entirely to the drawer", () => {
    expect(cashDigitalBreakdown(100, "Cash")).toEqual({ cash: 100, digital: 0 });
  });

  it("routes card and bank transfer entirely to digital (regression for drawer over-count)", () => {
    expect(cashDigitalBreakdown(100, "Card")).toEqual({ cash: 0, digital: 100 });
    expect(cashDigitalBreakdown(100, "Bank Transfer")).toEqual({ cash: 0, digital: 100 });
    expect(cashDigitalBreakdown(100, "UPI")).toEqual({ cash: 0, digital: 100 });
  });

  it("uses explicit split components", () => {
    expect(cashDigitalBreakdown(100, "Split", 60, 40)).toEqual({ cash: 60, digital: 40 });
  });

  it("falls back to all-cash for a zero-component split", () => {
    expect(cashDigitalBreakdown(100, "Split", 0, 0)).toEqual({ cash: 100, digital: 0 });
  });

  it("coerces non-numeric totals", () => {
    expect(cashDigitalBreakdown(NaN, "Cash")).toEqual({ cash: 0, digital: 0 });
  });
});
