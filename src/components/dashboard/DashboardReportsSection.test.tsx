import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DashboardReportsSection, ReportRow } from "./DashboardReportsSection";

const mockExportToCSV = vi.fn();
const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/lib/utils", async () => {
  const actual = await vi.importActual<typeof import("@/lib/utils")>("@/lib/utils");
  return {
    ...actual,
    exportToCSV: (...args: any[]) => mockExportToCSV(...args),
  };
});

const sampleJobs: ReportRow[] = [
  {
    id: "job-1",
    bill_number: "00011",
    created_at: new Date().toISOString(),
    device_type: "Mobile",
    brand: "Apple",
    model: "iPhone 13",
    complaint: "Display broken",
    status: "Working",
    technician_assigned: "Suresh",
    customers: {
      name: "Arun Kumar",
      mobile_number: "9876543210",
    },
    payments: {
      estimated_amount: 4500,
      advance_paid: 1000,
      amount_collected: 0,
      discount: 0,
      tax_percentage: 0,
      balance_due: 3500,
      payment_status: "Partially Paid",
      payment_method: "Cash",
    },
    warranties: null,
  },
  {
    id: "job-2",
    bill_number: "00012",
    created_at: new Date().toISOString(),
    device_type: "Laptop",
    brand: "Dell",
    model: "XPS 13",
    complaint: "Battery issue",
    status: "Delivered",
    technician_assigned: "Sajith",
    delivered_by: "Sajith",
    customers: {
      name: "Priya Devi",
      mobile_number: "9123456789",
    },
    payments: {
      estimated_amount: 3000,
      advance_paid: 0,
      amount_collected: 3000,
      discount: 0,
      tax_percentage: 0,
      balance_due: 0,
      payment_status: "Paid",
      payment_method: "GPay",
    },
    warranties: null,
  },
];

function renderReports() {
  return render(
    <MemoryRouter>
      <DashboardReportsSection jobs={sampleJobs} isLoading={false} />
    </MemoryRouter>
  );
}

describe("DashboardReportsSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders staff collections without duplicating the ticket ledger or KPI cards", () => {
    renderReports();

    expect(screen.getByText("Staff Collections & Audit Reports")).toBeTruthy();
    expect(screen.getByText("Sajith")).toBeTruthy();
    expect(screen.getByText("Suresh")).toBeTruthy();

    // Ticket ledger lives in the dedicated /jobs tab, not on Dashboard
    expect(screen.queryByText(/Ticket Ledger \(/)).toBeNull();
    expect(screen.queryByText("Today's Revenue")).toBeNull();
    expect(screen.queryByText("Filtered Revenue")).toBeNull();
  });

  it("navigates to /jobs via Open Job List and exports CSV", () => {
    renderReports();

    fireEvent.click(screen.getByRole("button", { name: /open job list/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/jobs");

    fireEvent.click(screen.getByRole("button", { name: /export to csv/i }));
    expect(mockExportToCSV).toHaveBeenCalledTimes(1);
    const [rows, filename] = mockExportToCSV.mock.calls[0];
    expect(rows).toHaveLength(2);
    expect(filename).toContain("NTCS_Financial_Ledger_Report_ALL");
  });
});
