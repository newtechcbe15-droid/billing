/**
 * Shared payment-method normalizer.
 *
 * The three money-entry points (job intake, delivery collection, and the
 * Revenue/Expense ledger form) historically used inconsistent method labels
 * ("UPI", "GPay", "Card", "Bank Transfer", "GPay from MD", "Split", ...).
 * Every module that needs to know how much of a transaction is physical drawer
 * cash versus a digital (bank/UPI/card) transfer must go through this helper so
 * the classification stays identical everywhere.
 */

export type MethodKind = "cash" | "digital" | "split";

// Substrings that mark a non-cash (digital) settlement. Order/content here is
// the single source of truth for "did this money touch the cash drawer?".
const DIGITAL_KEYWORDS = [
  "gpay",
  "g pay",
  "upi",
  "phonepe",
  "paytm",
  "card",
  "bank",
  "netbank",
  "online",
  "neft",
  "imps",
  "rtgs",
  "transfer", // "Bank Transfer"
];

/**
 * Classify a raw method label into cash / digital / split.
 * Unknown or empty labels (including "Cash", "Other") fall back to cash, which
 * preserves the drawer's historical treatment of ambiguous entries.
 * Note: "Bank Transfer" matches on "transfer"; "GPay from MD" matches on "gpay".
 */
export function classifyMethod(method?: string | null): MethodKind {
  const m = (method || "").toLowerCase().trim();
  if (!m) return "cash";
  if (m === "split") return "split";
  if (DIGITAL_KEYWORDS.some((k) => m.includes(k))) return "digital";
  return "cash";
}

/** True only when the money physically moves through the shop cash drawer. */
export function isDrawerCash(method?: string | null): boolean {
  return classifyMethod(method) === "cash";
}

export interface CashDigitalBreakdown {
  cash: number;
  digital: number;
}

/**
 * Split a transaction total into the portion that moved through the cash drawer
 * and the portion settled digitally.
 *
 * - Split: uses the explicit cash/gpay components (falls back to all-cash when
 *   both components are zero, e.g. a legacy row).
 * - Digital (UPI / GPay / Card / Bank Transfer): entire amount is digital.
 * - Cash / Other / unknown: entire amount is drawer cash.
 */
export function cashDigitalBreakdown(
  total: number,
  method?: string | null,
  splitCash: number = 0,
  splitGpay: number = 0
): CashDigitalBreakdown {
  const amt = Number(total) || 0;
  const kind = classifyMethod(method);

  if (kind === "split") {
    const sc = Number(splitCash) || 0;
    const sg = Number(splitGpay) || 0;
    if (sc === 0 && sg === 0) return { cash: amt, digital: 0 };
    return { cash: sc, digital: sg };
  }

  if (kind === "digital") return { cash: 0, digital: amt };
  return { cash: amt, digital: 0 };
}
