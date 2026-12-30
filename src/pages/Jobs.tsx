import { useState, useMemo, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { localDB } from "@/lib/localDB";
import { exportToCSV, formatCurrency } from "@/lib/utils";
import { useServiceJobs } from "@/hooks/useServiceJobs";
import { useToast } from "@/hooks/use-toast";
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
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InvoicePrint } from "@/components/service-job/InvoicePrint";
import {
  FileSpreadsheet,
  Search,
  Printer,
  Lock,
  Trash2,
  Loader2,
  Edit,
  Plus,
  CheckSquare,
  X,
} from "lucide-react";

const STATUS_COLOR_MAP: Record<string, string> = {
  Collected: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20",
  Working: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20",
  Waiting: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  Ready: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20",
  Return: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20",
  Delivered: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  "Delivered Return": "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
};

const EDITABLE_STATUSES = ["Collected", "Working", "Waiting", "Ready", "Return"] as const;

const isLockedStatus = (status: string) =>
  status === "Delivered" || status === "Delivered Return";

const StatusCell = ({
  job,
  onSave,
}: {
  job: any;
  onSave: (id: string, status: string, comment?: string) => void;
}) => {
  const existingReason = job.returnReason || job.return_reason || "";
  const existingWaitingComment = job.waiting_comment || "";
  const [draftStatus, setDraftStatus] = useState(job.status);
  const [draftReason, setDraftReason] = useState(existingReason);
  const [draftWaitingComment, setDraftWaitingComment] = useState(existingWaitingComment);

  const isChanged =
    draftStatus !== job.status ||
    (draftStatus === "Return" && draftReason !== existingReason) ||
    (draftStatus === "Waiting" && draftWaitingComment !== existingWaitingComment);

  useEffect(() => {
    setDraftStatus(job.status);
    setDraftReason(job.returnReason || job.return_reason || "");
    setDraftWaitingComment(job.waiting_comment || "");
  }, [job.status, job.returnReason, job.return_reason, job.waiting_comment]);

  if (isLockedStatus(job.status)) {
    return (
      <Badge
        variant="outline"
        className={`font-mono text-[10px] font-bold uppercase gap-1 px-2 py-0.5 ${STATUS_COLOR_MAP[job.status] || ""}`}
      >
        <Lock className="w-2.5 h-2.5" /> {job.status}
      </Badge>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 flex-wrap">
        <select
          aria-label={`Pipeline status for bill ${job.bill_number}`}
          value={draftStatus}
          onChange={(e) => setDraftStatus(e.target.value)}
          className="border border-border/80 rounded-lg px-2 py-1 text-[10px] font-bold uppercase bg-background outline-none cursor-pointer hover:bg-muted"
        >
          {EDITABLE_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
          {![...EDITABLE_STATUSES, "Delivered", "Delivered Return"].includes(job.status) && (
            <option value={job.status}>{job.status}</option>
          )}
        </select>
        {draftStatus === "Return" && (
          <Input
            type="text"
            value={draftReason}
            onChange={(e) => setDraftReason(e.target.value)}
            placeholder="Reason for return..."
            className="h-6 w-32 text-[10px] px-1.5"
          />
        )}
        {draftStatus === "Waiting" && (
          <Input
            type="text"
            value={draftWaitingComment}
            onChange={(e) => setDraftWaitingComment(e.target.value)}
            placeholder="Add waiting comment..."
            className="h-6 w-36 text-[10px] px-1.5"
          />
        )}
        {isChanged && (
          <Button
            size="sm"
            onClick={() =>
              onSave(
                job.id,
                draftStatus,
                draftStatus === "Return"
                  ? draftReason
                  : draftStatus === "Waiting"
                  ? draftWaitingComment
                  : undefined
              )
            }
            className="h-6 px-2 text-[10px] font-bold bg-primary hover:bg-primary/90 text-primary-foreground rounded"
          >
            Save
          </Button>
        )}
      </div>
      {job.status === "Waiting" && existingWaitingComment && !isChanged && (
        <p className="text-[10px] text-amber-600 dark:text-amber-400 truncate max-w-[200px]" title={existingWaitingComment}>
          {existingWaitingComment}
        </p>
      )}
    </div>
  );
};

export default function Jobs() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { useJobsQuery, useDeleteJobMutation } = useServiceJobs();

  const { data: jobsData = [], isLoading } = useJobsQuery();
  const deleteJobMutation = useDeleteJobMutation();

  // Filters
  const [timeframe, setTimeframe] = useState<"all" | "today" | "month" | "year">("all");
  const [deviceFilter, setDeviceFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [globalSearch, setGlobalSearch] = useState<string>(searchParams.get("q") || "");

  // Multiselect & Bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<string>("Working");
  const [bulkComment, setBulkComment] = useState<string>("");
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);

  // Modals
  const [selectedJob, setSelectedJob] = useState<any | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [printJob, setPrintJob] = useState<any | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [jobToDelete, setJobToDelete] = useState<any | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  useEffect(() => {
    const q = searchParams.get("q");
    if (q !== null) {
      setGlobalSearch(q);
    }
  }, [searchParams]);

  const statusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
      comment,
    }: {
      id: string;
      status: string;
      comment?: string;
    }) => {
      const updates: Record<string, any> = { status };
      if (status === "Return" && comment !== undefined) {
        updates.returnReason = comment;
        updates.return_reason = comment;
      } else if (status === "Waiting") {
        updates.waiting_comment = (comment || "").trim() || null;
      }
      await localDB.jobs.update(id, updates);
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["serviceJobs"] });
      queryClient.invalidateQueries({ queryKey: ["dashboardMetricsMaster"] });
      queryClient.invalidateQueries({ queryKey: ["pendingDeliveryFeed"] });
      toast({
        title: "Status Updated",
        description: `Ticket moved to ${variables.status}.`,
      });
    },
    onError: (err: Error) => {
      toast({
        variant: "destructive",
        title: "Status Update Failed",
        description: err.message || "Could not update ticket status.",
      });
    },
  });

  const handleStatusChange = (id: string, status: string, comment?: string) => {
    statusMutation.mutate({ id, status, comment });
  };

  const handleOpenView = (job: any) => {
    setSelectedJob(job);
    setIsModalOpen(true);
  };

  const handleOpenPrint = (job: any) => {
    setPrintJob(job);
    setIsPrintModalOpen(true);
  };

  const handleConfirmDelete = () => {
    if (!jobToDelete) return;
    deleteJobMutation.mutate(jobToDelete.id, {
      onSuccess: () => {
        setIsDeleteDialogOpen(false);
        setJobToDelete(null);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(jobToDelete.id);
          return next;
        });
        if (selectedJob?.id === jobToDelete.id) {
          setIsModalOpen(false);
          setSelectedJob(null);
        }
      },
    });
  };

  const processedRecords = useMemo(() => {
    let dataset = [...jobsData] as any[];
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

    if (globalSearch.trim()) {
      const target = globalSearch.toLowerCase().trim();
      dataset = dataset.filter(
        (r) =>
          r.bill_number?.toLowerCase().includes(target) ||
          (r.customers?.name || "").toLowerCase().includes(target) ||
          (r.customers?.mobile_number || "").toLowerCase().includes(target) ||
          r.brand?.toLowerCase().includes(target) ||
          r.model?.toLowerCase().includes(target) ||
          (r.imei_serial_number || "").toLowerCase().includes(target) ||
          (r.waiting_comment || "").toLowerCase().includes(target)
      );
    }

    return dataset;
  }, [jobsData, timeframe, deviceFilter, statusFilter, globalSearch]);

  const selectedVisibleJobs = useMemo(
    () => processedRecords.filter((r) => selectedIds.has(r.id)),
    [processedRecords, selectedIds]
  );

  const allVisibleSelected =
    processedRecords.length > 0 && selectedVisibleJobs.length === processedRecords.length;

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        processedRecords.forEach((r) => next.delete(r.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        processedRecords.forEach((r) => next.add(r.id));
        return next;
      });
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const bulkStatusMutation = useMutation({
    mutationFn: async () => {
      const targets = selectedVisibleJobs.filter((j) => !isLockedStatus(j.status));
      const skipped = selectedVisibleJobs.length - targets.length;
      if (targets.length === 0) {
        throw new Error("All selected tickets are already delivered and locked.");
      }

      const updates: Record<string, any> = { status: bulkStatus };
      if (bulkStatus === "Waiting") {
        updates.waiting_comment = bulkComment.trim() || null;
      } else if (bulkStatus === "Return") {
        updates.returnReason = bulkComment.trim();
        updates.return_reason = bulkComment.trim();
      }

      for (const job of targets) {
        await localDB.jobs.update(job.id, updates);
      }

      return { updatedCount: targets.length, skipped };
    },
    onSuccess: ({ updatedCount, skipped }) => {
      queryClient.invalidateQueries({ queryKey: ["serviceJobs"] });
      queryClient.invalidateQueries({ queryKey: ["dashboardMetricsMaster"] });
      queryClient.invalidateQueries({ queryKey: ["pendingDeliveryFeed"] });
      setSelectedIds(new Set());
      setBulkComment("");
      toast({
        title: "Bulk Status Updated",
        description:
          skipped > 0
            ? `Updated ${updatedCount} ticket(s) to ${bulkStatus}. Skipped ${skipped} locked delivered ticket(s).`
            : `Updated ${updatedCount} ticket(s) to ${bulkStatus}.`,
      });
    },
    onError: (err: Error) => {
      toast({
        variant: "destructive",
        title: "Bulk Update Failed",
        description: err.message || "Could not update selected tickets.",
      });
    },
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        await deleteJobMutation.mutateAsync(id);
      }
      return ids.length;
    },
    onSuccess: (count) => {
      setIsBulkDeleteOpen(false);
      setSelectedIds(new Set());
      toast({
        title: "Bulk Delete Complete",
        description: `Deleted ${count} selected service ticket(s).`,
      });
    },
    onError: (err: Error) => {
      toast({
        variant: "destructive",
        title: "Bulk Delete Failed",
        description: err.message || "Could not delete selected tickets.",
      });
    },
  });

  const financialSummary = useMemo(() => {
    let totalGrossReceipts = 0;
    let totalOutstandingDue = 0;
    let completeDeliveredCount = 0;

    processedRecords.forEach((rec) => {
      if (rec.payments) {
        totalGrossReceipts += (rec.payments.advance_paid || 0) + (rec.payments.amount_collected || 0);
        totalOutstandingDue += rec.payments.balance_due || 0;
      }
      if (rec.status === "Delivered") {
        completeDeliveredCount++;
      }
    });

    return { totalGrossReceipts, totalOutstandingDue, completeDeliveredCount };
  }, [processedRecords]);

  const exportJobsToCsv = (records: any[], filenamePrefix: string) => {
    const formatted = records.map((r) => ({
      "Bill Number": r.bill_number,
      "Log Date": new Date(r.created_at).toLocaleDateString("en-IN"),
      "Customer Name": r.customers?.name || "N/A",
      "Contact Phone": r.customers?.mobile_number || "N/A",
      "Asset Type": r.device_type,
      "Model Profile": `${r.brand} ${r.model}`,
      "Operational Status": r.status,
      "Waiting Comment": r.waiting_comment || "",
      "Technician Assigned": r.technician_assigned,
      "Net Receipts collected (INR)":
        (r.payments?.advance_paid || 0) + (r.payments?.amount_collected || 0),
      "Outstanding Remainder Due (INR)": r.payments?.balance_due || 0,
      "Payment Status Mapping": r.payments?.payment_status || "Unpaid",
    }));
    exportToCSV(formatted, `${filenamePrefix}_${timeframe.toUpperCase()}`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/80 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              Service Jobs & Ticket Ledger
            </h1>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track repair tickets, update statuses, inspect dossiers, print bills, or create new jobs.
          </p>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-auto">
          <Button
            variant="outline"
            onClick={() => exportJobsToCsv(processedRecords, "NTCS_Jobs_Ledger")}
            disabled={processedRecords.length === 0}
            className="text-xs font-bold gap-2 h-10 px-4 rounded-xl"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Export CSV
          </Button>
          <Button
            onClick={() => navigate("/jobs/new")}
            className="h-10 px-4 text-xs font-bold gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-500/20"
          >
            <Plus className="w-4 h-4" />
            <span>New Job / Billing</span>
          </Button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <Card className="cockpit-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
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

        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search jobs by Bill #, Customer Name, Mobile, Model, or IMEI..."
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
            className="pl-9 h-9 text-xs rounded-xl bg-background"
          />
        </div>
      </Card>

      {/* Bulk Action Toolbar */}
      {selectedVisibleJobs.length > 0 && (
        <Card className="cockpit-card rounded-2xl p-3.5 border-primary/40 bg-primary/5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Badge className="font-mono text-xs font-bold px-2.5 py-1">
              {selectedVisibleJobs.length} Selected
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds(new Set())}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Clear
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <select
              aria-label="Bulk status target"
              value={bulkStatus}
              onChange={(e) => {
                setBulkStatus(e.target.value);
                setBulkComment("");
              }}
              className="border border-border/80 rounded-xl px-2.5 py-1 text-xs font-bold bg-background h-8 outline-none"
            >
              {EDITABLE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            {(bulkStatus === "Waiting" || bulkStatus === "Return") && (
              <Input
                type="text"
                value={bulkComment}
                onChange={(e) => setBulkComment(e.target.value)}
                placeholder={
                  bulkStatus === "Waiting"
                    ? "Bulk waiting comment..."
                    : "Bulk return reason..."
                }
                className="h-8 w-48 text-xs rounded-xl bg-background"
              />
            )}

            <Button
              type="button"
              size="sm"
              disabled={bulkStatusMutation.isPending}
              onClick={() => bulkStatusMutation.mutate()}
              className="h-8 px-3 text-xs font-bold rounded-xl"
            >
              {bulkStatusMutation.isPending ? "Updating..." : "Apply Status"}
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => exportJobsToCsv(selectedVisibleJobs, "NTCS_Selected_Jobs")}
              className="h-8 px-3 text-xs font-bold rounded-xl gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              Export Selected
            </Button>

            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={bulkDeleteMutation.isPending}
              onClick={() => setIsBulkDeleteOpen(true)}
              className="h-8 px-3 text-xs font-bold rounded-xl gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Selected
            </Button>
          </div>
        </Card>
      )}

      {/* Ticket Ledger Table */}
      <Card className="cockpit-card rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/20">
          <div className="flex items-center gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Ticket Ledger ({processedRecords.length} Records)
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={processedRecords.length === 0}
              onClick={toggleSelectAll}
              className="h-7 px-2.5 text-[11px] font-bold gap-1.5 rounded-lg"
            >
              <CheckSquare className="w-3.5 h-3.5 text-primary" />
              {allVisibleSelected ? "Deselect All" : "Select All"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <Badge
              variant="outline"
              className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
            >
              Collected: {formatCurrency(financialSummary.totalGrossReceipts)}
            </Badge>
            <Badge variant="outline" className="bg-rose-500/10 text-rose-500 border-rose-500/20">
              Due: {formatCurrency(financialSummary.totalOutstandingDue)}
            </Badge>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">
              Delivered: {financialSummary.completeDeliveredCount}
            </Badge>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="border-b border-border/80 hover:bg-transparent">
                <TableHead className="w-10 py-3.5 text-center">
                  <input
                    type="checkbox"
                    aria-label="Select all jobs"
                    disabled={processedRecords.length === 0}
                    checked={allVisibleSelected}
                    ref={(el) => {
                      if (el) {
                        el.indeterminate =
                          selectedVisibleJobs.length > 0 && !allVisibleSelected;
                      }
                    }}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                  />
                </TableHead>
                <TableHead className="text-xs font-bold uppercase py-3.5">Bill #</TableHead>
                <TableHead className="text-xs font-bold uppercase py-3.5">Customer</TableHead>
                <TableHead className="text-xs font-bold uppercase py-3.5">Asset</TableHead>
                <TableHead className="text-xs font-bold uppercase py-3.5">Defect</TableHead>
                <TableHead className="text-xs font-bold uppercase py-3.5">Pipeline Status</TableHead>
                <TableHead className="text-xs font-bold uppercase py-3.5 text-right">Collected</TableHead>
                <TableHead className="text-xs font-bold uppercase py-3.5 text-right">Balance Due</TableHead>
                <TableHead className="text-xs font-bold uppercase py-3.5 text-center">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx}>
                    <TableCell colSpan={9} className="py-4">
                      <div className="h-6 rounded bg-muted/60 animate-pulse" />
                    </TableCell>
                  </TableRow>
                ))
              ) : processedRecords.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-12 text-center text-xs text-muted-foreground">
                    No matching service tickets found for active filter constraints.
                  </TableCell>
                </TableRow>
              ) : (
                processedRecords.map((job) => {
                  const collected =
                    (job.payments?.advance_paid || 0) + (job.payments?.amount_collected || 0);
                  const balance = job.payments?.balance_due || 0;
                  const isSelected = selectedIds.has(job.id);
                  return (
                    <TableRow
                      key={job.id}
                      data-state={isSelected ? "selected" : undefined}
                      className={`border-b border-border/40 hover:bg-muted/30 transition-colors text-xs ${
                        isSelected ? "bg-primary/5" : ""
                      }`}
                    >
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select bill ${job.bill_number}`}
                          checked={isSelected}
                          onChange={() => toggleSelectRow(job.id)}
                          className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                        />
                      </TableCell>
                      <TableCell className="font-mono font-bold text-foreground">
                        <button
                          type="button"
                          onClick={() => handleOpenView(job)}
                          className="text-primary hover:underline"
                          title="View ticket details"
                        >
                          #{job.bill_number}
                        </button>
                      </TableCell>
                      <TableCell>
                        <div className="font-bold text-foreground">
                          {job.customers?.name || "Client"}
                        </div>
                        <div className="text-[10px] font-mono text-muted-foreground">
                          {job.customers?.mobile_number}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold text-foreground">
                          {job.brand} {job.model}
                        </div>
                        <div className="text-[10px] text-muted-foreground capitalize">
                          {job.device_type}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[180px] truncate text-muted-foreground">
                        {job.complaint}
                      </TableCell>
                      <TableCell>
                        <StatusCell job={job} onSave={handleStatusChange} />
                      </TableCell>
                      <TableCell className="text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(collected)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-rose-500">
                        {balance > 0 ? formatCurrency(balance) : "₹0.00"}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-1">
                          {!isLockedStatus(job.status) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => navigate(`/delivery?search=${encodeURIComponent(job.bill_number || "")}`)}
                              className="h-7 px-2.5 rounded-lg text-xs font-semibold"
                              title="Deliver & Collect Payment"
                            >
                              Delivery
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => navigate(`/edit-job/${job.id}`)}
                            className="h-7 w-7 rounded-lg text-muted-foreground hover:text-primary"
                            title="Edit Service Job"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Ticket Details View Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-black uppercase text-foreground">
              Ticket Details #{selectedJob?.bill_number}
            </DialogTitle>
          </DialogHeader>
          {selectedJob && (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 p-3 bg-muted/40 rounded-xl border border-border/60">
                <div>
                  <span className="text-[10px] uppercase text-muted-foreground font-bold block">
                    Customer
                  </span>
                  <p className="font-bold text-foreground">{selectedJob.customers?.name}</p>
                  <p className="font-mono text-muted-foreground">
                    {selectedJob.customers?.mobile_number}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase text-muted-foreground font-bold block">
                    Device
                  </span>
                  <p className="font-bold text-foreground">
                    {selectedJob.brand} {selectedJob.model}
                  </p>
                  <p className="text-muted-foreground capitalize">{selectedJob.device_type}</p>
                </div>
              </div>

              <div className="p-3 bg-muted/20 rounded-xl border border-border/60 space-y-1">
                <span className="text-[10px] uppercase text-muted-foreground font-bold block">
                  Defect
                </span>
                <p className="font-medium text-foreground">{selectedJob.complaint}</p>
              </div>

              {selectedJob.waiting_comment && (
                <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/20 space-y-1">
                  <span className="text-[10px] uppercase text-amber-600 dark:text-amber-400 font-bold block">
                    Waiting Comment
                  </span>
                  <p className="font-medium text-foreground">{selectedJob.waiting_comment}</p>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 p-3 bg-muted/40 rounded-xl border border-border/60 font-mono text-center">
                <div>
                  <span className="text-[9px] uppercase text-muted-foreground font-bold block">
                    Estimate
                  </span>
                  <p className="font-bold">₹{selectedJob.payments?.estimated_amount || 0}</p>
                </div>
                <div>
                  <span className="text-[9px] uppercase text-muted-foreground font-bold block">
                    Advance
                  </span>
                  <p className="font-bold text-emerald-500">
                    ₹{selectedJob.payments?.advance_paid || 0}
                  </p>
                </div>
                <div>
                  <span className="text-[9px] uppercase text-muted-foreground font-bold block">
                    Balance
                  </span>
                  <p className="font-bold text-rose-500">
                    ₹{selectedJob.payments?.balance_due || 0}
                  </p>
                </div>
              </div>

              {selectedJob.payments?.payment_method === "Split" && (
                <div className="p-3 bg-primary/5 rounded-xl border border-primary/20 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary block">
                    Split Payment Method Breakdown
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-center font-mono">
                    <div className="p-2 rounded-lg bg-background/80 border border-border/40">
                      <span className="text-[9px] uppercase text-muted-foreground font-bold block">
                        Cash Split
                      </span>
                      <p className="font-bold text-emerald-500 text-sm">
                        ₹{selectedJob.payments?.split_cash || 0}
                      </p>
                    </div>
                    <div className="p-2 rounded-lg bg-background/80 border border-border/40">
                      <span className="text-[9px] uppercase text-muted-foreground font-bold block">
                        GPay / UPI Split
                      </span>
                      <p className="font-bold text-blue-500 text-sm">
                        ₹{selectedJob.payments?.split_gpay || 0}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter className="mt-2 flex flex-row items-center justify-between sm:justify-between w-full">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                setJobToDelete(selectedJob);
                setIsDeleteDialogOpen(true);
              }}
              className="gap-1.5 font-bold text-xs"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Ticket</span>
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
                Close
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsModalOpen(false);
                  handleOpenPrint(selectedJob);
                }}
              >
                Print Bill
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setIsModalOpen(false);
                  navigate(`/edit-job/${selectedJob?.id}`);
                }}
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
              >
                Edit Ticket
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Print Modal */}
      <Dialog open={isPrintModalOpen} onOpenChange={setIsPrintModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-card">
          <DialogHeader>
            <DialogTitle className="text-xs font-black uppercase text-foreground">
              Print Preview
            </DialogTitle>
          </DialogHeader>
          {printJob && (
            <div className="border rounded-xl p-4 bg-white text-black">
              <InvoicePrint
                companySettings={{
                  company_name: "NEW TECHNOLOGY Mobile and Laptop Service Centre",
                  address: "Singanallur, Coimbatore, Tamil Nadu",
                  phone: "+91 98422 12345",
                  terms_conditions: "All repair works carry checking warranty.",
                }}
                jobDetails={{
                  bill_number: printJob.bill_number,
                  created_at: printJob.created_at,
                  device_type: printJob.device_type,
                  brand: printJob.brand,
                  model: printJob.model,
                  imei_serial_number: printJob.imei_serial_number || "",
                  accessories_received: printJob.accessories_received || [],
                  device_condition: printJob.device_condition || "",
                  complaint: printJob.complaint,
                  technician_assigned: printJob.technician_assigned || "Suresh",
                  estimated_delivery_date: printJob.estimated_delivery_date || "",
                  status: printJob.status,
                  billed_by: printJob.billed_by || "Suresh",
                  customers: {
                    name: printJob.customers?.name || "",
                    mobile_number: printJob.customers?.mobile_number || "",
                    address: printJob.customers?.address || "",
                  },
                  payments: {
                    estimated_amount: printJob.payments?.estimated_amount || 0,
                    advance_paid: printJob.payments?.advance_paid || 0,
                    amount_collected: printJob.payments?.amount_collected || 0,
                    discount: printJob.payments?.discount || 0,
                    tax_percentage: printJob.payments?.tax_percentage || 0,
                    balance_due: printJob.payments?.balance_due || 0,
                    payment_method: printJob.payments?.payment_method || "Cash",
                  },
                }}
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsPrintModalOpen(false)}>
              Close
            </Button>
            <Button
              onClick={() => window.print()}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
            >
              <Printer className="w-4 h-4 mr-1.5" /> Print Now
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Service Job Confirmation Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-black uppercase text-destructive flex items-center gap-2">
              <Trash2 className="w-4 h-4" />
              <span>Delete Service Job #{jobToDelete?.bill_number}</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-muted-foreground leading-relaxed">
              Are you sure you want to permanently delete this service job from the registry?
            </p>
            {jobToDelete && (
              <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-xl space-y-1">
                <p className="font-bold text-foreground">
                  Customer:{" "}
                  <span className="font-normal">
                    {jobToDelete.customers?.name || "Client"} (
                    {jobToDelete.customers?.mobile_number || "N/A"})
                  </span>
                </p>
                <p className="font-bold text-foreground">
                  Device:{" "}
                  <span className="font-normal">
                    {jobToDelete.brand} {jobToDelete.model} ({jobToDelete.device_type})
                  </span>
                </p>
                <p className="font-bold text-foreground">
                  Defect: <span className="font-normal">{jobToDelete.complaint}</span>
                </p>
                <p className="text-[11px] text-destructive font-semibold pt-1">
                  Warning: Deleting this job will also remove its associated payment ledger and
                  warranty entries. This action cannot be reversed.
                </p>
              </div>
            )}
          </div>
          <DialogFooter className="flex flex-row justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={deleteJobMutation.isPending}
              onClick={() => {
                setIsDeleteDialogOpen(false);
                setJobToDelete(null);
              }}
              className="text-xs font-semibold rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleteJobMutation.isPending}
              onClick={handleConfirmDelete}
              className="text-xs font-bold gap-1.5 rounded-xl shadow-xs"
            >
              {deleteJobMutation.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Yes, Delete Job</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Delete Confirmation Dialog */}
      <Dialog open={isBulkDeleteOpen} onOpenChange={setIsBulkDeleteOpen}>
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-sm font-black uppercase text-destructive flex items-center gap-2">
              <Trash2 className="w-4 h-4" />
              <span>Delete {selectedVisibleJobs.length} Selected Job(s)</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-muted-foreground leading-relaxed">
              Are you sure you want to permanently delete the {selectedVisibleJobs.length} selected
              service job(s)? Associated payment and warranty records will also be removed.
            </p>
          </div>
          <DialogFooter className="flex flex-row justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={bulkDeleteMutation.isPending}
              onClick={() => setIsBulkDeleteOpen(false)}
              className="text-xs font-semibold rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={bulkDeleteMutation.isPending}
              onClick={() => bulkDeleteMutation.mutate(selectedVisibleJobs.map((j) => j.id))}
              className="text-xs font-bold gap-1.5 rounded-xl shadow-xs"
            >
              {bulkDeleteMutation.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Yes, Delete Selected</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
