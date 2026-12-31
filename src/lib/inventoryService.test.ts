import { describe, it, expect, vi } from "vitest";
import { findDuplicateStockItem, StockRecord } from "./inventoryService";

vi.mock("./localDB", () => ({ localDB: {} }));

describe("findDuplicateStockItem", () => {
  it("finds normalized duplicate entries ignoring case and extra spaces", () => {
    const stocks: StockRecord[] = [
      {
        id: "s-1",
        item: "Display",
        buyed_from: "Kaveri",
        quantity: 4,
        supported_model: "iPhone 13",
        box_no: "A-1",
      },
    ];
    const match = findDuplicateStockItem(stocks, {
      item: " display ",
      buyed_from: "kaveri",
      supported_model: "iphone  13",
      box_no: "a-1",
    });
    expect(match?.id).toBe("s-1");
  });
});
