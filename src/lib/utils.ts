import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(amount)
}

/**
 * Single source of truth for a job's billed total, amount paid, outstanding
 * balance and payment status. Used by intake, delivery and the dashboard so the
 * numbers never drift between screens.
 */
export function computeBilling(input: {
  estimatedAmount?: number;
  discount?: number;
  taxPercentage?: number;
  advancePaid?: number;
  amountCollected?: number;
}) {
  const est = Number(input.estimatedAmount) || 0;
  const disc = Number(input.discount) || 0;
  const taxPct = Number(input.taxPercentage) || 0;
  const advance = Number(input.advancePaid) || 0;
  const collected = Number(input.amountCollected) || 0;

  const subtotal = Math.max(0, est - disc);
  const netTotal = subtotal + subtotal * (taxPct / 100);
  const paidTotal = advance + collected;
  const balanceDue = Math.max(0, netTotal - paidTotal);

  let status: "Paid" | "Partially Paid" | "Unpaid" = "Unpaid";
  if (netTotal > 0 && paidTotal >= netTotal) {
    status = "Paid";
  } else if (paidTotal > 0) {
    status = "Partially Paid";
  }

  return { subtotal, netTotal, paidTotal, balanceDue, status };
}

export function exportToCSV(data: any[], filename: string) {
  if (data.length === 0) return;
  const keys = Object.keys(data[0]);
  const csvContent =
    "data:text/csv;charset=utf-8," +
    [keys.join(",")].concat(
      data.map((row) => keys.map((k) => row[k]).join(","))
    ).join("\n");
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function numberToWords(num: number): string {
  const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  let numStr = num.toString();
  if (numStr.length > 9) return 'overflow';
  let n = ('000000000' + numStr).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/);
  if (!n) return ''; 
  let str = '';
  str += (Number(n[1]) != 0) ? (a[Number(n[1])] || b[Number(n[1][0])] + ' ' + a[Number(n[1][1])]) + 'Crore ' : '';
  str += (Number(n[2]) != 0) ? (a[Number(n[2])] || b[Number(n[2][0])] + ' ' + a[Number(n[2][1])]) + 'Lakh ' : '';
  str += (Number(n[3]) != 0) ? (a[Number(n[3])] || b[Number(n[3][0])] + ' ' + a[Number(n[3][1])]) + 'Thousand ' : '';
  str += (Number(n[4]) != 0) ? (a[Number(n[4])] || b[Number(n[4][0])] + ' ' + a[Number(n[4][1])]) + 'Hundred ' : '';
  str += (Number(n[5]) != 0) ? ((str != '') ? 'and ' : '') + (a[Number(n[5])] || b[Number(n[5][0])] + ' ' + a[Number(n[5][1])]) : '';
  return str.trim() ? str.trim() + ' Rupees Only' : '';
}
