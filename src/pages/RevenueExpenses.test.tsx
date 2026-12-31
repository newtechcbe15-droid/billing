import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RevenueExpenses from "./RevenueExpenses";

const db = vi.hoisted(() => ({
  jobs: [] as any[],
  payments: [] as any[],
  warranties: [] as any[],
  expenses: [] as any[],
  salaries: [] as any[],
}));
const mockToast = vi.hoisted(() => vi.fn());

vi.mock("@/lib/localDB", () => {
  const table = (name: keyof typeof db) => ({
    getAll: async () => db[name].map((r) => ({ ...r })),
    update: async (id: string, updates: any) => {
      const row = db[name].find((r) => r.id === id);
      return row ? Object.assign(row, updates) : null;
    },
    delete: async (id: string) => {
      db[name] = db[name].filter((r) => r.id !== id);
    },
  });
  return {
    generateId: () => "test-id",
    localDB: {
      jobs: table("jobs"),
      payments: table("payments"),
      warranties: table("warranties"),
      expenses: table("expenses"),
      salaries: table("salaries"),
    },
  };
});

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: mockToast }) }));

const isoDay = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().split("T")[0];
const today = isoDay(0);
const yesterday = isoDay(-1);

const openEditor = async () => {
  fireEvent.click(await screen.findByLabelText("Edit delivery date for bill B-1"));
  return screen.findByLabelText("Delivery Date");
};

describe("ledger delivery date edit", () => {
  beforeEach(() => {
    mockToast.mockClear();
    db.jobs = [
      { id: "j1", bill_number: "B-1", brand: "Samsung", model: "A52", status: "Delivered", created_at: `${isoDay(-5)}T10:00:00Z` },
      { id: "j2", bill_number: "B-2", status: "Working", created_at: `${today}T00:00:00Z` },
    ];
    db.payments = [
      { id: "p1", job_id: "j1", amount_collected: 700, payment_method: "Cash", payment_date: today },
      { id: "p2", job_id: "j2", amount_collected: 100, payment_method: "Cash", payment_date: today },
    ];
    db.warranties = [
      { id: "w1", job_id: "j1", warranty_duration: "Custom", warranty_start_date: today, warranty_expiry_date: isoDay(10) },
    ];
    db.expenses = [
      { id: "e1", type: "Expense", description: "Salary advance tea", amount: 50, payment_method: "Cash", date: today },
      { id: "e2", type: "Revenue", description: "Scrap", amount: 90, payment_method: "Split", split_cash: 40, split_gpay: 50, date: today },
    ];
    db.salaries = [{ id: "s1", staff_name: "Ravi", amount: 300, payment_method: "Cash", date: today }];
    db.jobs[0].custom_warranty_days = 10;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <RevenueExpenses />
      </QueryClientProvider>
    );
  });

  it("moves the collection and warranty to the new date, carrying cash into today's opening balance", async () => {
    expect((await screen.findByText("B-1")).closest("tr")!.children[3].textContent).toBe("Samsung A52");
    const input = await openEditor();
    expect(screen.queryByLabelText("Edit delivery date for bill B-2")).toBeNull();

    fireEvent.change(input, { target: { value: yesterday } });
    fireEvent.click(screen.getByText("Save Date"));

    await waitFor(() => expect(screen.queryByText("B-1")).toBeNull());
    expect(db.payments[0]).toMatchObject({ payment_date: yesterday, amount_collected: 700 });
    expect(db.warranties[0]).toMatchObject({ warranty_start_date: yesterday, warranty_expiry_date: isoDay(9) });

    const opening = screen.getByText("Opening Balance Brought Forward").closest("tr")!;
    expect(opening.textContent).toContain("700.00");
  });

  it.each([["future", 1], ["before the ticket date", -6]])("rejects a date %s", async (_, offset) => {
    const input = await openEditor();
    fireEvent.change(input, { target: { value: isoDay(offset) } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
    expect(db.payments[0].payment_date).toBe(today);
  });

  it("edits an expense", async () => {
    fireEvent.click(await screen.findByLabelText(/Edit entry: Salary advance tea/));
    fireEvent.change(await screen.findByDisplayValue("50"), { target: { value: "75" } });
    fireEvent.click(screen.getByText("Save Changes"));

    await waitFor(() => expect(screen.queryByText("Save Changes")).toBeNull());
    expect(db.expenses[0]).toMatchObject({ type: "Expense", description: "Salary advance tea", amount: 75, date: today });
    expect(db.expenses).toHaveLength(2);
  });

  it("keeps a split revenue's breakdown when only its date changes", async () => {
    fireEvent.click(await screen.findByLabelText(/Edit entry: Scrap/));
    fireEvent.click(await screen.findByText("Yesterday"));
    fireEvent.click(screen.getByText("Save Changes"));

    await waitFor(() => expect(db.expenses[1].date).toBe(yesterday));
    expect(db.expenses[1]).toMatchObject({ type: "Revenue", amount: 90, split_cash: 40, split_gpay: 50 });
  });

  it("edits only the amount and date of a salary", async () => {
    fireEvent.click(await screen.findByLabelText(/Edit entry: Salary: Ravi/));
    fireEvent.change(await screen.findByDisplayValue("300"), { target: { value: "350" } });
    expect(screen.queryByText("Payment Method")).toBeNull();
    fireEvent.click(screen.getByText("Save Changes"));

    await waitFor(() => expect(db.salaries[0].amount).toBe(350));
    expect(db.expenses).toHaveLength(2);
  });

  it("deletes from the edit pop-up, only after confirmation and from the right table", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(await screen.findByLabelText(/Edit entry: Salary advance tea/));
    fireEvent.click(await screen.findByText("Delete Entry"));
    expect(db.expenses).toHaveLength(2);

    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByText("Delete Entry"));
    await waitFor(() => expect(db.expenses.map((e) => e.id)).toEqual(["e2"]));
    expect(db.salaries).toHaveLength(1);
    confirm.mockRestore();
  });
});
