import { describe, it, expect } from "vitest";
import { amountDue, deliverySettlement } from "./utils";

describe("delivery settlement", () => {
  it("asks only for money not yet paid", () => {
    expect(deliverySettlement({ estimated_amount: 2000, advance_paid: 500, amount_collected: 500 })).toEqual({ alreadyPaid: 1000, remaining: 1000 });
    expect(deliverySettlement({ estimated_amount: 800, payment_method: "Split", split_cash: 300, split_gpay: 200 })).toEqual({ alreadyPaid: 500, remaining: 300 });
    expect(deliverySettlement(null)).toEqual({ alreadyPaid: 0, remaining: 0 });
  });

  it("shows nothing due on a returned device", () => {
    expect(amountDue({ status: "Delivered Return", payments: { balance_due: 800 } })).toBe(0);
    expect(amountDue({ status: "Return", payments: { balance_due: 800 } })).toBe(0);
    expect(amountDue({ status: "Ready", payments: { balance_due: 800 } })).toBe(800);
  });
});
