import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Stock from "./Stock";

const mockStockGetAll = vi.fn();
const mockStockGetById = vi.fn();
const mockStockInsert = vi.fn();
const mockStockUpdate = vi.fn();
const mockStockDelete = vi.fn();
const mockStockSave = vi.fn();
const mockMovementsGetAll = vi.fn();
const mockMovementsInsert = vi.fn();
const mockAdjustStock = vi.fn();
const mockToast = vi.fn();

vi.mock("@/lib/localDB", () => ({
  generateId: () => "new-stock-id",
  localDB: {
    stock: {
      getAll: (...args: any[]) => mockStockGetAll(...args),
      getById: (...args: any[]) => mockStockGetById(...args),
      insert: (...args: any[]) => mockStockInsert(...args),
      update: (...args: any[]) => mockStockUpdate(...args),
      delete: (...args: any[]) => mockStockDelete(...args),
      save: (...args: any[]) => mockStockSave(...args),
    },
    stock_movements: {
      getAll: (...args: any[]) => mockMovementsGetAll(...args),
      insert: (...args: any[]) => mockMovementsInsert(...args),
    },
    adjustStock: (...args: any[]) => mockAdjustStock(...args),
  },
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    profile: { id: "admin-1", full_name: "Suresh", role: "Admin" },
  }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

function renderStock() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <Stock />
    </QueryClientProvider>
  );
}

describe("Stock page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStockGetById.mockResolvedValue(null);
    mockMovementsGetAll.mockResolvedValue([]);
    mockMovementsInsert.mockResolvedValue({});
  });

  it("displays positive On-Hand Units separately from Low Stock and Out / Deficit badges", async () => {
    mockStockGetAll.mockResolvedValue([
      {
        id: "1",
        item: "Display",
        buyed_from: "Kaveri",
        quantity: 5,
        supported_model: "iPhone 13",
        box_no: "A-1",
        min_stock_level: 2,
      },
      {
        id: "2",
        item: "Battery",
        buyed_from: "Surya",
        quantity: 1,
        supported_model: "Galaxy S21",
        box_no: "B-2",
        min_stock_level: 2,
      },
      {
        id: "3",
        item: "Back Glass",
        buyed_from: "Chennai Spares",
        quantity: -2,
        supported_model: "OnePlus 11",
        box_no: "C-1",
        min_stock_level: 2,
      },
    ]);

    renderStock();

    await waitFor(() => {
      expect(screen.getByText("iPhone 13")).toBeTruthy();
    });

    // On-hand units should sum 5 + 1 = 6 (not subtract -2 deficit)
    expect(screen.getByText("On-Hand Units:").parentElement?.textContent).toContain("6");
    expect(screen.getByText("Low Stock:").parentElement?.textContent).toContain("1");
    expect(screen.getByText("Out / Deficit:").parentElement?.textContent).toContain("1");
  });

  it("inserts new unique stock via insert() rather than full-table save()", async () => {
    mockStockGetAll.mockResolvedValue([]);
    mockStockInsert.mockImplementation(async (item) => item);

    renderStock();

    await waitFor(() => {
      expect(screen.getByText("No inventory matches found.")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /add inventory item/i }));

    const modelInput = screen.getByPlaceholderText("e.g. iPhone 13, Galaxy S21");
    fireEvent.change(modelInput, { target: { value: "Pixel 8" } });

    const submitBtn = screen.getByRole("button", { name: /save to inventory/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockStockInsert).toHaveBeenCalledTimes(1);
    });
    expect(mockStockSave).not.toHaveBeenCalled();
    expect(mockStockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        item: "Display",
        buyed_from: "Local",
        supported_model: "Pixel 8",
        quantity: 1,
      })
    );
  });

  it("merges duplicate additions into existing stock via adjustStock", async () => {
    const existing = {
      id: "stk-existing",
      item: "Display",
      buyed_from: "Kaveri",
      quantity: 2,
      supported_model: "iPhone 13",
      box_no: "A-1",
    };
    mockStockGetAll.mockResolvedValue([existing]);
    mockAdjustStock.mockResolvedValue({
      item: { ...existing, quantity: 3 },
      usedRpc: true,
    });

    renderStock();

    await waitFor(() => {
      expect(screen.getByText("iPhone 13")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /add inventory item/i }));
    fireEvent.change(screen.getByPlaceholderText("e.g. iPhone 13, Galaxy S21"), {
      target: { value: "iPhone 13" },
    });
    fireEvent.change(screen.getByPlaceholderText("e.g. Box A-3"), {
      target: { value: "A-1" },
    });

    fireEvent.click(screen.getByRole("button", { name: /save to inventory/i }));

    await waitFor(() => {
      expect(mockAdjustStock).toHaveBeenCalledWith(
        expect.objectContaining({
          stockId: "stk-existing",
          delta: 1,
          reason: "Restock (Merged Add)",
        })
      );
    });
    expect(mockStockInsert).not.toHaveBeenCalled();
  });

  it("supports inline +1/-1 adjustments and preserves custom part/vendor in Edit modal", async () => {
    const customItem = {
      id: "stk-custom",
      item: "Back Glass",
      buyed_from: "Chennai Spares",
      quantity: 3,
      supported_model: "iPhone 14",
      box_no: "D-4",
      min_stock_level: 2,
      cost_price: 450,
    };
    mockStockGetAll.mockResolvedValue([customItem]);
    mockAdjustStock.mockResolvedValue({
      item: { ...customItem, quantity: 4 },
      usedRpc: true,
    });

    renderStock();

    await waitFor(() => {
      expect(screen.getByText("iPhone 14")).toBeTruthy();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /increase stock for back glass iphone 14/i })
    );

    await waitFor(() => {
      expect(mockAdjustStock).toHaveBeenCalledWith(
        expect.objectContaining({
          stockId: "stk-custom",
          delta: 1,
          reason: "Quick Restock (+1)",
        })
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /edit back glass iphone 14/i }));

    await waitFor(() => {
      expect(screen.getByText("Update Stock Item")).toBeTruthy();
    });

    expect((screen.getByPlaceholderText("Custom part category") as HTMLInputElement).value).toBe(
      "Back Glass"
    );
    expect((screen.getByPlaceholderText("Custom vendor name") as HTMLInputElement).value).toBe(
      "Chennai Spares"
    );
  });

  it("preserves min_stock_level=0 on add and allows metadata edit on -1 shortage rows without overwriting concurrent quantity", async () => {
    mockStockGetAll.mockResolvedValue([
      {
        id: "stk-neg",
        item: "Display",
        buyed_from: "Kaveri",
        quantity: -1,
        supported_model: "iPhone 12",
        box_no: "",
        min_stock_level: 0,
        cost_price: 2500,
        notes: "Urgent reorder",
      },
    ]);
    mockStockUpdate.mockResolvedValue({});
    mockStockInsert.mockImplementation(async (item) => item);

    renderStock();

    await waitFor(() => {
      expect(screen.getByText("iPhone 12")).toBeTruthy();
    });

    // Open Edit on the -1 shortage item, change box_no only, and save (must not be blocked by min=0 or overwrite quantity)
    fireEvent.click(screen.getByRole("button", { name: /edit display iphone 12/i }));
    await waitFor(() => {
      expect(screen.getByText("Update Stock Item")).toBeTruthy();
    });

    fireEvent.change(screen.getByPlaceholderText("e.g. B-04"), {
      target: { value: "R-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(mockStockUpdate).toHaveBeenCalledWith(
        "stk-neg",
        expect.objectContaining({
          box_no: "R-1",
          min_stock_level: 0,
          notes: "Urgent reorder",
        })
      );
    });
    // Quantity wasn't changed, so adjustStock must not run
    expect(mockAdjustStock).not.toHaveBeenCalled();

    // Also verify adding a new item with Low Alert At = 0 preserves 0 instead of 2
    await waitFor(() => {
      expect(screen.queryByText("Update Stock Item")).toBeNull();
    });
    fireEvent.click(screen.getByRole("button", { name: /add inventory item/i }));
    const lowAlertInputs = screen.getAllByPlaceholderText("2");
    fireEvent.change(lowAlertInputs[0], { target: { value: "0" } });
    fireEvent.change(screen.getByPlaceholderText("e.g. iPhone 13, Galaxy S21"), {
      target: { value: "Galaxy A54" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save to inventory/i }));

    await waitFor(() => {
      expect(mockStockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          supported_model: "Galaxy A54",
          min_stock_level: 0,
        })
      );
    });
  });

  it("reconciles edited quantity against fresh DB quantity when concurrent deduction happened", async () => {
    mockStockGetAll.mockResolvedValue([
      {
        id: "stk-conc",
        item: "Battery",
        buyed_from: "Surya",
        quantity: 5,
        supported_model: "OnePlus 9",
        box_no: "B-1",
      },
    ]);
    // While modal is open, DB dropped from 5 to 4
    mockStockGetById.mockResolvedValue({
      id: "stk-conc",
      quantity: 4,
    });
    mockStockUpdate.mockResolvedValue({});
    mockAdjustStock.mockResolvedValue({ item: { id: "stk-conc", quantity: 10 } });

    renderStock();

    await waitFor(() => {
      expect(screen.getByText("OnePlus 9")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /edit battery oneplus 9/i }));
    await waitFor(() => {
      expect(screen.getByText("Update Stock Item")).toBeTruthy();
    });

    const qtyInput = screen.getByDisplayValue("5");
    fireEvent.change(qtyInput, { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(mockAdjustStock).toHaveBeenCalledWith(
        expect.objectContaining({
          stockId: "stk-conc",
          delta: 6, // 10 - 4 (fresh DB quantity), not 10 - 5
          reason: "Manual Stock Edit",
        })
      );
    });
  });
});
