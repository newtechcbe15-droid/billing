import { useState, useMemo } from "react";
import { exportToCSV, formatCurrency, computeBilling } from "@/lib/utils";
import { cashDigitalBreakdown } from "@/lib/paymentMethod";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  FileSpreadsheet,
  Search,
  Users,
  Wallet,
  Smartphone,
  BarChart3,
  ArrowRight,
} from "lucide-react";

export interface ReportRow {
  id: string;
  bill_number: string;
  created_at: string;
  device_type: "Mobile" | "Laptop" | "PC";
  brand: string;
  model: string;
  complaint: string;
  status: string;
  technician_assigned: string;
  delivered_by?: string;
  device_password_pin?: string;
  accessories_received?: string[];
  imei_serial_number?: string;
  device_condition?: string;
  estimated_delivery_date?: string;
  billed_by?: string;
  return_reason?: string;
  returnReason?: string;
  customers: {
    name: string;
    mobile_number: string;
    address?: string;
  } | null;
  payments: {
    estimated_amount: number;
    advance_paid: number;
    amount_collected: number;
    discount: number;
    tax_percentage: number;
    balance_due: number;
    payment_status: "Paid" | "Partially Paid" | "Unpaid";
    payment_method?: string;
    payment_date?: string;
    split_cash?: number;
    split_gpay?: number;
  } | null;
  warranties: {
    warranty_duration: string;
    warranty_expiry_date: string | null;
    warranty_status: string;
  } | null;
}

interface DashboardReportsSectionProps {
  jobs: ReportRow[];
  isLoading: boolean;
}

export function DashboardReportsSection({
  jobs: reportsData,
  isLoading,
}: DashboardReportsSectionProps) {
  const navigate = useNavigate();

  // Filters
  const [timeframe, setTimeframe] = useState<"all" | "today" | "month" | "year">("all");
  const [deviceFilter, setDeviceFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [techSearch, setTechSearch] = useState<string>("");

  // Filter records
  const processedRecords = useMemo(() => {
    let dataset = [...reportsData];
    const todayStr = new Date().toISOString().split("T")[0];
    const currentYearStr = new Date().getFullYear().toString();
    const currentMonth = new Date().getMonth();

    if (timeframe === "today") {
      dataset = dataset.filter((r) => r.created_at?.split("T")[0] === todayStr);
    } else if (timeframe === "month") {
      dataset = dataset.filter((r) => {
        const d = new Date(r.created_at);
        return d.getMonth() === currentMonth && d.getFullYear().toString() === currentYearStr;
      });
    } else if (timeframe === "year") {
      dataset = dataset.filter((r) => r.created_at?.startsWith(currentYearStr));
    }

    if (deviceFilter !== "ALL") {
      dataset = dataset.filter((r) => r.device_type === deviceFilter);
    }

    if (statusFilter !== "ALL") {
      dataset = dataset.filter((r) => r.status === statusFilter);
    }

    return dataset;
  }, [reportsData, timeframe, deviceFilter, statusFilter]);

  // Staff Collection Analysis by timeframe & filters
  const staffCollectionsData = useMemo(() => {
    let grandTotal = 0;
    let grandCash = 0;
    let grandGPay = 0;
    let grandTickets = 0;

    const staffMap: Record<
      string,
      {
        name: string;
        ticketsCount: number;
        cashCollected: number;
        gpayCollected: number;
        totalCollected: number;
      }
    > = {};

    processedRecords.forEach((job) => {
      const p = job.payments;
      if (!p) return;

      const isSplit = p.payment_method === "Split";
      const totalSplit = (Number(p.split_cash) || 0) + (Number(p.split_gpay) || 0);
      const delAmt =
        Number(p.amount_collected) > 0
          ? Number(p.amount_collected)
          : isSplit && totalSplit > 0
          ? totalSplit
          : 0;
      const advAmt = Number(p.advance_paid) || 0;
      const totalJobCollected = delAmt + advAmt;

      if (totalJobCollected > 0 || job.status === "Delivered") {
        const staff = job.delivered_by || job.technician_assigned || "Unassigned";
        if (!staffMap[staff]) {
          staffMap[staff] = {
            name: staff,
            ticketsCount: 0,
            cashCollected: 0,
            gpayCollected: 0,
            totalCollected: 0,
          };
        }

        staffMap[staff].ticketsCount += 1;
        grandTickets += 1;

        // Classify via the shared normalizer so UPI/Card/Bank are counted as
        // digital (GPay) rather than falling through to physical cash.
        const { cash: cashPortion, digital: gpayPortion } = cashDigitalBreakdown(
          totalJobCollected,
          p.payment_method,
          Number(p.split_cash) || 0,
          Number(p.split_gpay) || 0
        );

        staffMap[staff].cashCollected += cashPortion;
        staffMap[staff].gpayCollected += gpayPortion;
        staffMap[staff].totalCollected += cashPortion + gpayPortion;

        grandCash += cashPortion;
        grandGPay += gpayPortion;
        grandTotal += cashPortion + gpayPortion;
      }
    });

    const staffList = Object.values(staffMap)
      .map((st) => ({
        ...st,
        percent: grandTotal > 0 ? Math.round((st.totalCollected / grandTotal) * 100) : 0,
      }))
      .sort((a, b) => b.totalCollected - a.totalCollected);

    return {
      grandTotal,
      grandCash,
      grandGPay,
      grandTickets,
      staffList,
    };
  }, [processedRecords]);

  const filteredStaffCollections = useMemo(() => {
    if (!techSearch.trim()) return staffCollectionsData.staffList;
    const q = techSearch.toLowerCase().trim();
    return staffCollectionsData.staffList.filter((st) => st.name.toLowerCase().includes(q));
  }, [staffCollectionsData.staffList, techSearch]);

  // Export CSV
  const triggerSpreadsheetExport = () => {
    const formatted = processedRecords.map((r) => ({
      "Bill Number": r.bill_number,
      "Log Date": new Date(r.created_at).toLocaleDateString("en-IN"),
      "Customer Name": r.customers?.name || "N/A",
      "Contact Phone": r.customers?.mobile_number || "N/A",
      "Asset Type": r.device_type,
      "Model Profile": `${r.brand} ${r.model}`,
      "Operational Status": r.status,
      "Technician Assigned": r.technician_assigned,
      "Net Receipts collected (INR)":
        (r.payments?.advance_paid || 0) + (r.payments?.amount_collected || 0),
      // Recompute from the billed total rather than trusting a possibly-stale
      // stored balance_due / payment_status, so the export matches the dashboard.
      "Outstanding Remainder Due (INR)": computeBilling({
        estimatedAmount: r.payments?.estimated_amount,
        discount: r.payments?.discount,
        taxPercentage: r.payments?.tax_percentage,
        advancePaid: r.payments?.advance_paid,
        amountCollected: r.payments?.amount_collected,
      }).balanceDue,
      "Payment Status Mapping": computeBilling({
        estimatedAmount: r.payments?.estimated_amount,
        discount: r.payments?.discount,
        taxPercentage: r.payments?.tax_percentage,
        advancePaid: r.payments?.advance_paid,
        amountCollected: r.payments?.amount_collected,
      }).status,
    }));
    exportToCSV(formatted, `NTCS_Financial_Ledger_Report_${timeframe.toUpperCase()}`);
  };

  return (
    <section id="reports-ledger" className="space-y-6 pt-2">
      {/* Reports Section Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-border/80 pt-6">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-black uppercase tracking-wider text-foreground">
              Staff Collections & Audit Reports
            </h2>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Technician collection breakdowns and CSV exports. Manage tickets in the Jobs tab.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => navigate("/jobs")}
            className="text-xs font-bold gap-1.5 h-9 px-3.5 rounded-xl"
          >
            <span>Open Job List</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
          <Button
            onClick={triggerSpreadsheetExport}
            disabled={processedRecords.length === 0}
            className="text-xs font-bold gap-2 h-9 px-4 rounded-xl shadow-md bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Export to CSV
          </Button>
        </div>
      </div>

      {/* Filter Toolbar Card */}
      <Card className="cockpit-card rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Timeframe selector pills */}
          <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-xl border border-border/60">
            {(["all", "today", "month", "year"] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframe(tf)}
                className={`px-3 py-1 rounded-lg text-xs font-bold capitalize transition-all ${
                  timeframe === tf
                    ? "bg-primary text-primary-foreground shadow-xs shadow-primary/20"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tf === "all"
                  ? "All Time"
                  : tf === "today"
                  ? "Today"
                  : tf === "month"
                  ? "This Month"
                  : "This Year"}
              </button>
            ))}
          </div>

          {/* Device and Status filters */}
          <div className="flex items-center gap-2 flex-wrap">
            <select
              aria-label="Filter by device type"
              value={deviceFilter}
              onChange={(e) => setDeviceFilter(e.target.value)}
              className="border border-border/80 rounded-xl px-2.5 py-1 text-xs font-semibold bg-background h-8 outline-none"
            >
              <option value="ALL">All Devices</option>
              <option value="Mobile">Mobile</option>
              <option value="Laptop">Laptop</option>
              <option value="PC">PC</option>
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-border/80 rounded-xl px-2.5 py-1 text-xs font-semibold bg-background h-8 outline-none"
            >
              <option value="ALL">All Statuses</option>
              <option value="Collected">Collected</option>
              <option value="Working">Working</option>
              <option value="Waiting">Waiting</option>
              <option value="Ready">Ready</option>
              <option value="Return">Return</option>
              <option value="Delivered">Delivered</option>
              <option value="Delivered Return">Delivered Return</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Technician Collection Performance Card */}
      <Card className="cockpit-card rounded-2xl overflow-hidden shadow-lg border-border/70">
        <div className="p-4 border-b border-border/60 bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-foreground block">
                Total Amount Collected by Staff (
                {timeframe === "all"
                  ? "All Time"
                  : timeframe === "today"
                  ? "Today"
                  : timeframe === "month"
                  ? "This Month"
                  : "This Year"}
                )
              </span>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Total repair bills and delivery collections accumulated per technician.
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search technician..."
              value={techSearch}
              onChange={(e) => setTechSearch(e.target.value)}
              className="pl-8 h-8 text-xs rounded-xl bg-background"
            />
          </div>
        </div>

        <div className="p-4 space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-muted/40 border border-border/60">
            <div className="space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                Total Staff Collections
              </span>
              <div className="text-base sm:text-lg font-black font-mono text-emerald-600 dark:text-emerald-400">
                {formatCurrency(staffCollectionsData.grandTotal)}
              </div>
            </div>

            <div className="space-y-0.5 border-l border-border/60 pl-2.5">
              <div className="flex items-center gap-1">
                <Wallet className="w-3 h-3 text-emerald-500" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                  Cash Collected
                </span>
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-foreground">
                {formatCurrency(staffCollectionsData.grandCash)}
              </div>
            </div>

            <div className="space-y-0.5 border-l border-border/60 pl-2.5">
              <div className="flex items-center gap-1">
                <Smartphone className="w-3 h-3 text-blue-500" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600">
                  GPay / UPI
                </span>
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-foreground">
                {formatCurrency(staffCollectionsData.grandGPay)}
              </div>
            </div>

            <div className="space-y-0.5 border-l border-border/60 pl-2.5">
              <div className="flex items-center gap-1">
                <BarChart3 className="w-3 h-3 text-primary" />
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Tickets Handled
                </span>
              </div>
              <div className="text-base sm:text-lg font-black font-mono text-foreground">
                {staffCollectionsData.grandTickets}{" "}
                <span className="text-xs font-normal text-muted-foreground">tickets</span>
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-border/60 hover:bg-transparent text-[11px] font-bold uppercase text-muted-foreground bg-muted/10">
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Staff Member</TableHead>
                  <TableHead className="text-center">Tickets Handled</TableHead>
                  <TableHead className="text-right">Cash Collected</TableHead>
                  <TableHead className="text-right">GPay / Online</TableHead>
                  <TableHead className="text-right">Total Collected</TableHead>
                  <TableHead className="w-28 text-center">Collection Share</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <TableRow key={idx}>
                      <TableCell colSpan={7} className="py-3">
                        <div className="h-5 rounded bg-muted/60 animate-pulse" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : filteredStaffCollections.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground text-xs">
                      No revenue collections recorded for this filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredStaffCollections.map((st, idx) => (
                    <TableRow
                      key={st.name}
                      className="border-b border-border/40 hover:bg-muted/30 text-xs"
                    >
                      <TableCell className="font-mono text-muted-foreground">{idx + 1}</TableCell>
                      <TableCell>
                        <span className="font-bold text-foreground">{st.name}</span>
                        <span className="text-[10px] text-muted-foreground block">Technician</span>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="outline" className="font-mono text-[10px] bg-muted/30">
                          {st.ticketsCount} {st.ticketsCount === 1 ? "ticket" : "tickets"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        {st.cashCollected > 0 ? formatCurrency(st.cashCollected) : "₹0"}
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-blue-600 dark:text-blue-400">
                        {st.gpayCollected > 0 ? formatCurrency(st.gpayCollected) : "₹0"}
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-foreground">
                        {formatCurrency(st.totalCollected)}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-muted-foreground">
                            {st.percent}%
                          </span>
                          <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-emerald-500 h-full rounded-full"
                              style={{ width: `${st.percent}%` }}
                              title={`${st.percent}% of total collection`}
                            />
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </Card>
    </section>
  );
}
