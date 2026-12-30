import { findDuplicateStockItem, StockRecord } from "./inventoryService";

const COLUMNS = [
  "id", "item", "supported_model", "box_no", "quantity",
  "min_stock_level", "vendor", "cost_price", "notes",
] as const;

export function toStockCsv(stocks: StockRecord[]): string {
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = stocks.map((s) =>
    COLUMNS.map((c) => cell(c === "vendor" ? s.buyed_from : s[c])).join(",")
  );
  return [COLUMNS.join(","), ...rows].join("\r\n");
}

/** Minimal CSV reader: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

export interface StockImportFields {
  item: string;
  supported_model: string;
  box_no: string;
  buyed_from: string;
  min_stock_level: number;
  cost_price: number;
  notes: string;
}

export interface StockImportPlan {
  adds: (StockImportFields & { quantity: number })[];
  updates: { id: string; fields: Partial<StockImportFields>; quantity?: number }[];
  unchanged: number;
  errors: string[];
}

/**
 * Work out what importing a file would do, without writing anything.
 * The file's quantity REPLACES the current one (it is not added), so importing an
 * exported file twice changes nothing. Items missing from the file are left alone.
 */
export function planStockImport(text: string, existing: StockRecord[]): StockImportPlan {
  const plan: StockImportPlan = { adds: [], updates: [], unchanged: 0, errors: [] };
  const [header, ...rows] = parseCsv(text);
  const names = (header || []).map((h) => h.trim().toLowerCase());
  const missing = ["item", "supported_model", "quantity"].filter((c) => !names.includes(c));
  if (missing.length) {
    plan.errors.push(`Missing column(s): ${missing.join(", ")}`);
    return plan;
  }

  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const line = index + 2;
    // undefined = the file has no such column, so keep the current value
    const get = (c: string) => (names.includes(c) ? (row[names.indexOf(c)] ?? "").trim() : undefined);
    const fail = (why: string) => { plan.errors.push(`Row ${line}: ${why}`); };

    const item = get("item")!;
    if (!item) return fail("item is empty");

    const numbers: Record<string, number | undefined> = {};
    for (const c of ["quantity", "min_stock_level", "cost_price"]) {
      const raw = get(c);
      if (!raw) continue;
      const n = Number(raw);
      if (!Number.isFinite(n) || (c !== "cost_price" && !Number.isInteger(n))) {
        return fail(`${c} "${raw}" is not a valid number`);
      }
      if (c !== "quantity" && n < 0) return fail(`${c} cannot be negative`);
      numbers[c] = n;
    }

    const fileFields: Partial<StockImportFields> = {
      item,
      supported_model: get("supported_model"),
      box_no: get("box_no"),
      buyed_from: get("vendor") || undefined,
      min_stock_level: numbers.min_stock_level,
      cost_price: numbers.cost_price,
      notes: get("notes"),
    };
    const key = {
      item,
      buyed_from: fileFields.buyed_from || "Local",
      supported_model: fileFields.supported_model || "",
      box_no: fileFields.box_no || "",
    };
    const id = get("id");
    const match = (id && existing.find((s) => s.id === id)) || findDuplicateStockItem(existing, key);
    const seenKey = match ? match.id : JSON.stringify(key).toLowerCase();
    if (seen.has(seenKey)) return fail("same item appears twice in the file");
    seen.add(seenKey);

    if (!match) {
      const quantity = numbers.quantity ?? 0;
      if (quantity < 0) return fail("quantity cannot be negative for a new item");
      plan.adds.push({
        ...key,
        quantity,
        min_stock_level: numbers.min_stock_level ?? 2,
        cost_price: numbers.cost_price ?? 0,
        notes: fileFields.notes || "",
      });
      return;
    }

    const current: StockImportFields = {
      item: match.item,
      supported_model: match.supported_model || "",
      box_no: match.box_no || "",
      buyed_from: match.buyed_from || "Local",
      min_stock_level: Number(match.min_stock_level ?? 2),
      cost_price: Number(match.cost_price ?? 0),
      notes: match.notes || "",
    };
    const fields = Object.fromEntries(
      Object.entries(fileFields).filter(
        ([k, v]) => v !== undefined && v !== String(current[k as keyof StockImportFields]).trim() && v !== current[k as keyof StockImportFields]
      )
    ) as Partial<StockImportFields>;

    let quantity: number | undefined;
    if (numbers.quantity !== undefined && numbers.quantity !== Number(match.quantity)) {
      if (numbers.quantity < 0) return fail("quantity cannot be changed to a negative number");
      quantity = numbers.quantity;
    }

    if (quantity === undefined && Object.keys(fields).length === 0) plan.unchanged++;
    else plan.updates.push({ id: match.id, fields, quantity });
  });
  return plan;
}
