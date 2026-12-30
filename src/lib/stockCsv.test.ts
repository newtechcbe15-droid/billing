import { describe, it, expect } from "vitest";
import { planStockImport, toStockCsv } from "./stockCsv";

const stock = [
  { id: "1", item: "Display", buyed_from: "Kaveri", quantity: 3, supported_model: 'A12, A13 "5G"', box_no: "B2", min_stock_level: 2, cost_price: 0 },
  { id: "2", item: "Display", buyed_from: "Surya", quantity: -1, supported_model: "Y12", box_no: "", min_stock_level: 0, cost_price: 450 },
];

describe("stock CSV", () => {
  it("round-trips an export with no changes, including commas, quotes and shortages", () => {
    expect(planStockImport(toStockCsv(stock), stock)).toEqual({ adds: [], updates: [], unchanged: 2, errors: [] });
  });

  it("replaces quantity, adds new items and leaves missing columns alone", () => {
    const csv = 'item,supported_model,box_no,quantity,vendor\nDisplay,"A12, A13 ""5G""",B2,7,Kaveri\nDisplay,Pixel 8,,2,';
    const plan = planStockImport(csv, stock);
    expect(plan.errors).toEqual([]);
    expect(plan.updates).toEqual([{ id: "1", fields: {}, quantity: 7 }]);
    expect(plan.adds).toEqual([expect.objectContaining({ supported_model: "Pixel 8", quantity: 2, buyed_from: "Local" })]);
  });

  it("reports bad rows and missing columns", () => {
    expect(planStockImport("item,quantity\nDisplay,1", stock).errors[0]).toContain("supported_model");
    const plan = planStockImport("item,supported_model,quantity\nDisplay,X,two\nDisplay,Z,-4\n,Q,1", stock);
    expect(plan.errors).toHaveLength(3);
    expect(plan.adds).toEqual([]);
  });
});
