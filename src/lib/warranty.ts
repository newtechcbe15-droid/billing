/**
 * Shared warranty vocabulary and expiry math.
 *
 * Before this existed, the intake form and the Delivery page spoke different
 * warranty "languages" (day-tiers vs month-tiers), and Delivery's expiry logic
 * silently fell through to "today" for any unrecognised value. One list + one
 * calculator keeps them in step.
 */

export const WARRANTY_DURATIONS = [
  "No Warranty",
  "1 Month",
  "3 Months",
  "6 Months",
  "1 Year",
  "Custom",
] as const;

export type WarrantyDuration = (typeof WARRANTY_DURATIONS)[number];

/**
 * Compute the expiry date (YYYY-MM-DD) for a warranty that starts on `startISO`
 * (defaults to today). Returns null for "No Warranty". For "Custom", pass the
 * number of days in `customDays`.
 */
export function computeWarrantyExpiry(
  duration: string,
  startISO?: string,
  customDays: number = 0
): string | null {
  if (!duration || duration === "No Warranty") return null;

  const start = startISO ? new Date(startISO) : new Date();
  if (Number.isNaN(start.getTime())) return null;
  const d = new Date(start);

  switch (duration) {
    case "1 Month":
      d.setMonth(d.getMonth() + 1);
      break;
    case "3 Months":
      d.setMonth(d.getMonth() + 3);
      break;
    case "6 Months":
      d.setMonth(d.getMonth() + 6);
      break;
    case "1 Year":
      d.setFullYear(d.getFullYear() + 1);
      break;
    case "Custom": {
      const days = Number(customDays) || 0;
      if (days <= 0) return null;
      d.setDate(d.getDate() + days);
      break;
    }
    default:
      return null; // unknown value → no silent "today" expiry
  }

  return d.toISOString().split("T")[0];
}
