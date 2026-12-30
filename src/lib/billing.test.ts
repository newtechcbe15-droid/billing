import { describe, it, expect } from "vitest";
import { computeBilling } from "./utils";

describe("computeBilling", () => {
  it("applies discount then tax on the discounted subtotal", () => {
    const b = computeBilling({ estimatedAmount: 1000, discount: 100, taxPercentage: 10 });
    // subtotal 900, tax 90 => net 990
    expect(b.subtotal).toBe(900);
    expect(b.netTotal).toBe(990);
  });

  it("computes outstanding balance from advance + collected", () => {
    const b = computeBilling({ estimatedAmount: 1000, advancePaid: 200, amountCollected: 300 });
    expect(b.paidTotal).toBe(500);
    expect(b.balanceDue).toBe(500);
    expect(b.status).toBe("Partially Paid");
  });

  it("marks fully paid and never returns negative balance", () => {
    const b = computeBilling({ estimatedAmount: 500, advancePaid: 500, amountCollected: 200 });
    expect(b.balanceDue).toBe(0);
    expect(b.status).toBe("Paid");
  });

  it("is Unpaid when nothing paid and net is positive", () => {
    const b = computeBilling({ estimatedAmount: 500 });
    expect(b.status).toBe("Unpaid");
    expect(b.balanceDue).toBe(500);
  });

  it("stays Unpaid when there is nothing to bill", () => {
    const b = computeBilling({});
    expect(b.netTotal).toBe(0);
    expect(b.status).toBe("Unpaid");
    expect(b.balanceDue).toBe(0);
  });
});
