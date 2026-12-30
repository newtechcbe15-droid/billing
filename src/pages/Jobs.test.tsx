import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import Jobs from "./Jobs";

const mockJobsGetAll = vi.fn();
const mockCustomersGetAll = vi.fn();
const mockPaymentsGetAll = vi.fn();
const mockWarrantiesGetAll = vi.fn();
const mockJobsUpdate = vi.fn();
const mockJobsDelete = vi.fn();
const mockExportToCSV = vi.fn();
const mockToast = vi.fn();
const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/lib/localDB", () => ({
  generateId: () => "test-id",
  localDB: {
    jobs: {
      getAll: (...args: any[]) => mockJobsGetAll(...args),
      update: (...args: any[]) => mockJobsUpdate(...args),
      delete: (...args: any[]) => mockJobsDelete(...args),
    },
    customers: {
      getAll: (...args: any[]) => mockCustomersGetAll(...args),
    },
    payments: {
      getAll: (...args: any[]) => mockPaymentsGetAll(...args),
      delete: vi.fn(),
    },
    warranties: {
      getAll: (...args: any[]) => mockWarrantiesGetAll(...args),
      delete: vi.fn(),
    },
  },
}));

vi.mock("@/lib/utils", async () => {
  const actual = await vi.importActual<typeof import("@/lib/utils")>("@/lib/utils");
  return {
    ...actual,
    exportToCSV: (...args: any[]) => mockExportToCSV(...args),
  };
});

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

function renderJobs(initialRoute = "/jobs") {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <Jobs />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Jobs page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockJobsUpdate.mockResolvedValue({});
    mockJobsDelete.mockResolvedValue({});
    mockCustomersGetAll.mockResolvedValue([
      { id: "cust-1", name: "Arun Kumar", mobile_number: "9876543210" },
      { id: "cust-2", name: "Priya Devi", mobile_number: "9123456789" },
      { id: "cust-3", name: "Karthik", mobile_number: "9000000001" },
    ]);
    mockPaymentsGetAll.mockResolvedValue([
      {
        id: "pay-1",
        job_id: "job-1",
        estimated_amount: 4500,
        advance_paid: 1000,
        amount_collected: 0,
        balance_due: 3500,
        payment_status: "Partially Paid",
      },
      {
        id: "pay-2",
        job_id: "job-2",
        estimated_amount: 3000,
        advance_paid: 0,
        amount_collected: 3000,
        balance_due: 0,
        payment_status: "Paid",
      },
      {
        id: "pay-3",
        job_id: "job-3",
        estimated_amount: 1500,
        advance_paid: 500,
        amount_collected: 0,
        balance_due: 1000,
        payment_status: "Partially Paid",
      },
    ]);
    mockWarrantiesGetAll.mockResolvedValue([]);
    mockJobsGetAll.mockResolvedValue([
      {
        id: "job-1",
        customer_id: "cust-1",
        bill_number: "00011",
        created_at: new Date().toISOString(),
        device_type: "Mobile",
        brand: "Apple",
        model: "iPhone 13",
        complaint: "Display broken",
        status: "Working",
        technician_assigned: "Suresh",
      },
      {
        id: "job-2",
        customer_id: "cust-2",
        bill_number: "00012",
        created_at: new Date().toISOString(),
        device_type: "Laptop",
        brand: "Dell",
        model: "XPS 13",
        complaint: "Battery issue",
        status: "Delivered",
        technician_assigned: "Sajith",
      },
      {
        id: "job-3",
        customer_id: "cust-3",
        bill_number: "00013",
        created_at: new Date().toISOString(),
        device_type: "Mobile",
        brand: "Samsung",
        model: "Galaxy S21",
        complaint: "Charging port",
        status: "Collected",
        technician_assigned: "Suresh",
      },
    ]);
  });

  it("renders job list and filters by ?q= search parameter", async () => {
    renderJobs("/jobs?q=00012");

    await waitFor(() => {
      expect(screen.getByText("#00012")).toBeTruthy();
    });
    expect(screen.queryByText("#00011")).toBeNull();
    expect(screen.getByText(/Delivered: 1/)).toBeTruthy();
  });

  it("updates ticket status to Return with reason and Waiting with comment", async () => {
    renderJobs();

    await waitFor(() => {
      expect(screen.getByText("#00011")).toBeTruthy();
    });

    // Return with reason
    const statusSelect1 = screen.getByLabelText("Pipeline status for bill 00011");
    fireEvent.change(statusSelect1, { target: { value: "Return" } });
    fireEvent.change(screen.getByPlaceholderText("Reason for return..."), {
      target: { value: "Board dead" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mockJobsUpdate).toHaveBeenCalledWith("job-1", {
        status: "Return",
        returnReason: "Board dead",
        return_reason: "Board dead",
      });
    });

    // Waiting with comment
    const statusSelect3 = screen.getByLabelText("Pipeline status for bill 00013");
    fireEvent.change(statusSelect3, { target: { value: "Waiting" } });
    fireEvent.change(screen.getByPlaceholderText("Add waiting comment..."), {
      target: { value: "Waiting for CC spare from Kaveri" },
    });
    const saveButtons = screen.getAllByRole("button", { name: "Save" });
    fireEvent.click(saveButtons[saveButtons.length - 1]);

    await waitFor(() => {
      expect(mockJobsUpdate).toHaveBeenCalledWith("job-3", {
        status: "Waiting",
        waiting_comment: "Waiting for CC spare from Kaveri",
      });
    });
  });

  it("supports multiselect, Select All, bulk Waiting status update, bulk export, and bulk delete", async () => {
    renderJobs();

    await waitFor(() => {
      expect(screen.getByText("#00011")).toBeTruthy();
    });

    // Select All selects all 3 visible jobs
    fireEvent.click(screen.getByLabelText("Select all jobs"));
    expect(screen.getByText("3 Selected")).toBeTruthy();

    // Bulk export exports all 3 selected rows
    fireEvent.click(screen.getByRole("button", { name: /export selected/i }));
    expect(mockExportToCSV).toHaveBeenCalledTimes(1);
    expect(mockExportToCSV.mock.calls[0][0]).toHaveLength(3);

    // Bulk status -> Waiting with comment updates only non-delivered jobs (job-1, job-3)
    fireEvent.change(screen.getByLabelText("Bulk status target"), {
      target: { value: "Waiting" },
    });
    fireEvent.change(screen.getByPlaceholderText("Bulk waiting comment..."), {
      target: { value: "Parts ordered" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply Status" }));

    await waitFor(() => {
      expect(mockJobsUpdate).toHaveBeenCalledTimes(2);
    });
    expect(mockJobsUpdate).toHaveBeenCalledWith("job-1", {
      status: "Waiting",
      waiting_comment: "Parts ordered",
    });
    expect(mockJobsUpdate).toHaveBeenCalledWith("job-3", {
      status: "Waiting",
      waiting_comment: "Parts ordered",
    });

    // Individual multiselect + bulk delete
    fireEvent.click(screen.getByLabelText("Select bill 00011"));
    fireEvent.click(screen.getByLabelText("Select bill 00013"));
    expect(screen.getByText("2 Selected")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /delete selected/i }));
    await waitFor(() => {
      expect(screen.getByText("Delete 2 Selected Job(s)")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /yes, delete selected/i }));

    await waitFor(() => {
      expect(mockJobsDelete).toHaveBeenCalledWith("job-1");
      expect(mockJobsDelete).toHaveBeenCalledWith("job-3");
    });
  });

  it("navigates to /jobs/new and exports CSV", async () => {
    renderJobs();

    await waitFor(() => {
      expect(screen.getByText("#00011")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /new job \/ billing/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/jobs/new");

    fireEvent.click(screen.getByRole("button", { name: /export csv/i }));
    expect(mockExportToCSV).toHaveBeenCalledTimes(1);
    const [rows, filename] = mockExportToCSV.mock.calls[0];
    expect(rows).toHaveLength(3);
    expect(filename).toContain("NTCS_Jobs_Ledger_ALL");
  });
});
