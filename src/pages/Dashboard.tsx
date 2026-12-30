import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ShieldAlert, IndianRupee, TrendingUp, Wrench } from "lucide-react";
import { localDB } from "@/lib/localDB";
import { formatCurrency } from "@/lib/utils";
import { Card } from "@/components/ui/card";

export default function Dashboard() {
  const navigate = useNavigate();

  const { data, error } = useQuery({
    queryKey: ["dashboardMetricsMaster"],
    queryFn: async () => {
      const todayISO = new Date().toISOString().split("T")[0];
      const startOfMonthISO = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split("T")[0];

      const rawJobs = await localDB.jobs.getAll();
      const rawPayments = await localDB.payments.getAll();
      const rawExpenses = await localDB.expenses.getAll();
      const paymentsMap = new Map(rawPayments.map((p: any) => [p.job_id, p]));

      let todayRevenueSum = 0;
      let monthlyRevenueSum = 0;

      rawJobs.forEach((job: any) => {
        const jobDateString = job.created_at?.split("T")[0];
        const payment: any = paymentsMap.get(job.id);

        if (payment) {
          // Attribute each receipt to the day it was actually taken: the advance
          // belongs to the job-creation date, the delivery collection to its
          // payment_date (falling back to creation date for legacy rows). This
          // keeps the dashboard in step with the Daily Cash Ledger.
          const advance = Number(payment.advance_paid) || 0;
          // Split deliveries sometimes store the total only in split_cash/_gpay
          // with amount_collected = 0; fall back to the split sum so the figure
          // matches the Financial Cockpit.
          const splitTotal = (Number(payment.split_cash) || 0) + (Number(payment.split_gpay) || 0);
          const collected = Number(payment.amount_collected) > 0
            ? Number(payment.amount_collected)
            : (payment.payment_method === "Split" ? splitTotal : 0);
          const collectedDate = (payment.payment_date || jobDateString || "").split("T")[0];

          const bucket = (amount: number, dateStr: string) => {
            if (!amount || !dateStr) return;
            if (dateStr === todayISO) todayRevenueSum += amount;
            if (dateStr >= startOfMonthISO && dateStr <= todayISO) monthlyRevenueSum += amount;
          };
          bucket(advance, jobDateString);
          bucket(collected, collectedDate);
        }
      });

      // Helper to identify initial cash / opening cash entries
      const isInitialCashEntry = (desc: string = "") => {
        const lower = desc.toLowerCase().trim();
        return (
          lower.includes("initial amount") ||
          lower.includes("initial cash") ||
          lower.includes("opening cash") ||
          lower.includes("opening balance") ||
          lower.includes("initial balance")
        );
      };

      // Include direct revenues in top metrics (STRICTLY EXCLUDING initial cash / opening cash)
      rawExpenses.forEach((e: any) => {
        if (e.type === "Revenue" && e.date && !isInitialCashEntry(e.description)) {
          const isSplit = e.payment_method === "Split";
          const revAmt = isSplit 
            ? ((Number(e.split_cash) || 0) + (Number(e.split_gpay) || 0)) 
            : (Number(e.amount) || 0);
          if (e.date === todayISO) {
            todayRevenueSum += revAmt;
          }
          if (e.date >= startOfMonthISO && e.date <= todayISO) {
            monthlyRevenueSum += revAmt;
          }
        }
      });

      return {
        todayRevenue: todayRevenueSum,
        monthlyRevenue: monthlyRevenueSum,
        // Every ticket not yet handed back to the customer
        pendingWorks: rawJobs.filter((j: any) => !String(j.status || "").startsWith("Delivered")).length,
      };
    }
  });

  if (error) {
    return (
      <div className="p-8 max-w-xl mx-auto my-12 border border-destructive/20 bg-destructive/10 rounded-2xl text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-destructive mx-auto" />
        <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">Error Ingesting Metrics</h3>
        <p className="text-xs text-muted-foreground leading-relaxed">
          {(error as Error).message || "An unexpected issue was encountered loading the dashboard."}
        </p>
      </div>
    );
  }

  const cards = [
    { label: "Today Revenue", value: data && formatCurrency(data.todayRevenue), icon: IndianRupee, tone: "bg-emerald-500/10 text-emerald-600", to: "/revenue" },
    { label: "Monthly Revenue", value: data && formatCurrency(data.monthlyRevenue), icon: TrendingUp, tone: "bg-primary/10 text-primary", to: "/revenue" },
    { label: "Pending Works", value: data && String(data.pendingWorks), icon: Wrench, tone: "bg-amber-500/10 text-amber-600", to: "/jobs" },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center gap-2 border-b border-border/80 pb-4">
        <span className="w-2 h-2 rounded-full bg-primary" />
        <h1 className="text-lg font-semibold tracking-tight text-foreground">Dashboard</h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {cards.map(({ label, value, icon: Icon, tone, to }) => (
          <button key={label} type="button" onClick={() => navigate(to)} className="text-left">
            <Card className="cockpit-card rounded-2xl p-6 space-y-4 hover:border-primary/40">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-muted-foreground">{label}</span>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}>
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <div className="text-3xl font-bold tracking-tight text-foreground">{value ?? "—"}</div>
            </Card>
          </button>
        ))}
      </div>
    </div>
  );
}
