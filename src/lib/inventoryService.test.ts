import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  detectReplacedPart,
  scoreStockCandidate,
  findDuplicateStockItem,
  deductInventoryForJob,
  StockRecord,
} from "./inventoryService";

const mockStockGetAll = vi.fn();
const mockStockInsert = vi.fn();
const mockAdjustStock = vi.fn();
const mockMovementsInsert = vi.fn();

vi.mock("./localDB", () => ({
  generateId: () => "generated-test-id",
  localDB: {
    stock: {
      getAll: (...args: any[]) => mockStockGetAll(...args),
      insert: (...args: any[]) => mockStockInsert(...args),
    },
    stock_movements: {
      insert: (...args: any[]) => mockMovementsInsert(...args),
    },
    adjustStock: (...args: any[]) => mockAdjustStock(...args),
  },
}));

describe("inventoryService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMovementsInsert.mockResolvedValue({});
  });

  describe("detectReplacedPart", () => {
    it("detects valid spare part keywords accurately", () => {
      expect(detectReplacedPart("Display broken")).toBe("Display");
      expect(detectReplacedPart("Touch glass cracked")).toBe("Display");
      expect(detectReplacedPart("Battery draining fast")).toBe("Battery");
      expect(detectReplacedPart("Charging port loose")).toBe("CC");
      expect(detectReplacedPart("CC board issue")).toBe("CC");
      expect(detectReplacedPart("Rear camera blurry")).toBe("Camera");
      expect(detectReplacedPart("Ringer speaker distorted")).toBe("Speaker");
      expect(detectReplacedPart("Power IC short")).toBe("IC");
      expect(detectReplacedPart("Waterlock (Display, CC)")).toBe("Display");
    });

    it("does not trigger false positives on substrings containing cc or ic", () => {
      expect(detectReplacedPart("Mic not working")).toBeNull();
      expect(detectReplacedPart("Diagnostic check only")).toBeNull();
      expect(detectReplacedPart("Accident damage back panel")).toBeNull();
      expect(detectReplacedPart("Account locked")).toBeNull();
      expect(detectReplacedPart("Physical button stuck")).toBeNull();
    });
  });

  describe("scoreStockCandidate", () => {
    const baseItem = (overrides: Partial<StockRecord>): StockRecord => ({
      id: "stk-1",
      item: "Display",
      buyed_from: "Kaveri",
      quantity: 2,
      supported_model: "iPhone 13",
      box_no: "A-1",
      ...overrides,
    });

    it("rejects mismatched numbered models sharing only brand name", () => {
      const score = scoreStockCandidate(
        baseItem({ supported_model: "iPhone 13 Pro" }),
        {
          partName: "Display",
          brandLower: "apple",
          modelLower: "iphone 15",
          fullModel: "apple iphone 15",
          supplierLower: "",
        }
      );
      expect(score).toBe(0);
    });

    it("matches multi-model entries and brand+model combinations", () => {
      const multiScore = scoreStockCandidate(
        baseItem({ supported_model: "iPhone 13, iPhone 14" }),
        {
          partName: "Display",
          brandLower: "apple",
          modelLower: "iphone 14",
          fullModel: "apple iphone 14",
          supplierLower: "",
        }
      );
      expect(multiScore).toBeGreaterThan(800);

      const tokenScore = scoreStockCandidate(
        baseItem({ supported_model: "Samsung Galaxy A51" }),
        {
          partName: "Display",
          brandLower: "samsung",
          modelLower: "a51",
          fullModel: "samsung a51",
          supplierLower: "",
        }
      );
      expect(tokenScore).toBeGreaterThan(600);
    });

    it("ranks positive in-stock items ahead of 0-stock items", () => {
      const inStock = scoreStockCandidate(
        baseItem({ id: "1", quantity: 3 }),
        {
          partName: "Display",
          brandLower: "apple",
          modelLower: "iphone 13",
          fullModel: "apple iphone 13",
          supplierLower: "",
        }
      );
      const outOfStock = scoreStockCandidate(
        baseItem({ id: "2", quantity: 0 }),
        {
          partName: "Display",
          brandLower: "apple",
          modelLower: "iphone 13",
          fullModel: "apple iphone 13",
          supplierLower: "",
        }
      );
      expect(inStock).toBeGreaterThan(outOfStock);
    });
  });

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

  describe("deductInventoryForJob", () => {
    it("skips deduction when job is already marked inventory_deducted", async () => {
      const result = await deductInventoryForJob({
        id: "job-1",
        brand: "Apple",
        model: "iPhone 13",
        complaint: "Display broken",
        inventory_deducted: true,
      });

      expect(result.deducted).toBe(false);
      expect(result.skippedReason).toBe("already_deducted");
      expect(mockStockGetAll).not.toHaveBeenCalled();
      expect(mockAdjustStock).not.toHaveBeenCalled();
    });

    it("skips auto-deduction for Laptop/PC unless displayChanged is explicitly true", async () => {
      const skipped = await deductInventoryForJob({
        id: "job-2",
        device_type: "Laptop",
        brand: "Dell",
        model: "Latitude 5420",
        complaint: "No Display",
      });
      expect(skipped.deducted).toBe(false);
      expect(skipped.skippedReason).toBe("non_mobile_device");

      mockStockGetAll.mockResolvedValueOnce([]);
      mockStockInsert.mockImplementationOnce(async (row) => row);
      const forced = await deductInventoryForJob({
        id: "job-2",
        device_type: "Laptop",
        brand: "Dell",
        model: "Latitude 5420",
        complaint: "No Display",
        displayChanged: true,
      });
      expect(forced.deducted).toBe(true);
      expect(forced.partName).toBe("Display");
      expect(mockStockInsert).toHaveBeenCalledTimes(1);
    });

    it("atomically deducts matching in-stock item via adjustStock", async () => {
      const stockRow: StockRecord = {
        id: "stk-13",
        item: "Display",
        buyed_from: "Kaveri",
        quantity: 3,
        supported_model: "Apple iPhone 13",
        box_no: "B-2",
      };
      mockStockGetAll.mockResolvedValueOnce([stockRow]);
      mockAdjustStock.mockResolvedValueOnce({
        item: { ...stockRow, quantity: 2 },
        usedRpc: true,
      });

      const result = await deductInventoryForJob({
        id: "job-3",
        bill_number: "00042",
        device_type: "Mobile",
        brand: "Apple",
        model: "iPhone 13",
        complaint: "Broken Screen",
        spare_part_supplier: "Kaveri",
        performed_by: "Suresh",
      });

      expect(result.deducted).toBe(true);
      expect(result.previousQuantity).toBe(3);
      expect(result.newQuantity).toBe(2);
      expect(mockAdjustStock).toHaveBeenCalledWith({
        stockId: "stk-13",
        delta: -1,
        reason: "Service Job Delivery",
        jobId: "job-3",
        billNumber: "00042",
        performedBy: "Suresh",
      });
    });

    it("deducts from the same part/model under another vendor instead of fabricating a -1 shortage", async () => {
      // Requested supplier is "Kaveri" but the Battery for this model is only
      // stocked under "Surya". Supplier is now a preference, so we deduct the
      // real Surya row rather than inserting a phantom -1 under Kaveri.
      mockStockGetAll.mockResolvedValueOnce([
        {
          id: "stk-other-sup",
          item: "Battery",
          buyed_from: "Surya",
          quantity: 5,
          supported_model: "Samsung A51",
          box_no: "C-1",
        },
      ]);
      mockAdjustStock.mockResolvedValueOnce({ item: { id: "stk-other-sup", quantity: 4 } });

      const result = await deductInventoryForJob({
        id: "job-4",
        bill_number: "00043",
        device_type: "Mobile",
        brand: "Samsung",
        model: "A51",
        complaint: "Battery",
        spare_part_supplier: "Kaveri",
      });

      expect(result.deducted).toBe(true);
      expect(result.newQuantity).toBe(4);
      expect(mockStockInsert).not.toHaveBeenCalled();
      expect(mockAdjustStock).toHaveBeenCalledWith(
        expect.objectContaining({ stockId: "stk-other-sup", delta: -1 })
      );
    });

    it("still creates a tracked -1 entry when the part/model is absent entirely", async () => {
      mockStockGetAll.mockResolvedValueOnce([
        {
          id: "stk-unrelated",
          item: "Display",
          buyed_from: "Surya",
          quantity: 5,
          supported_model: "Samsung A51",
          box_no: "C-1",
        },
      ]);
      mockStockInsert.mockImplementationOnce(async (row) => row);

      const result = await deductInventoryForJob({
        id: "job-5",
        bill_number: "00044",
        device_type: "Mobile",
        brand: "Samsung",
        model: "A51",
        complaint: "Battery",
        spare_part_supplier: "Kaveri",
      });

      expect(result.deducted).toBe(true);
      expect(result.newQuantity).toBe(-1);
      expect(mockAdjustStock).not.toHaveBeenCalled();
      expect(mockStockInsert).toHaveBeenCalledWith(
        expect.objectContaining({ item: "Battery", buyed_from: "Kaveri", quantity: -1 })
      );
    });
  });
});
