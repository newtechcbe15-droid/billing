import { localDB } from "./localDB";

export interface StockRecord {
  id: string;
  item: string;
  buyed_from: string;
  quantity: number;
  supported_model: string;
  box_no: string;
  min_stock_level?: number;
  cost_price?: number;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

const normalizeText = (value?: string | null) =>
  (value || "").toLowerCase().trim().replace(/\s+/g, " ");

/**
 * Find an existing stock item with the exact same normalized identity
 * (part, supplier, model, and bin) so additions can merge quantities cleanly.
 */
export function findDuplicateStockItem(
  stocks: StockRecord[],
  candidate: {
    item: string;
    buyed_from: string;
    supported_model: string;
    box_no: string;
  }
): StockRecord | undefined {
  const itemKey = normalizeText(candidate.item);
  const supplierKey = normalizeText(candidate.buyed_from || "Local");
  const modelKey = normalizeText(candidate.supported_model);
  const boxKey = normalizeText(candidate.box_no);

  return stocks.find(
    (s) =>
      normalizeText(s.item) === itemKey &&
      normalizeText(s.buyed_from || "Local") === supplierKey &&
      normalizeText(s.supported_model) === modelKey &&
      normalizeText(s.box_no) === boxKey
  );
}

/**
 * Adjust a stock item's quantity atomically and record a movement entry.
 */
export async function adjustStockWithLog(params: {
  stockId: string;
  delta: number;
  reason: string;
  jobId?: string | null;
  billNumber?: string | null;
  performedBy?: string | null;
}): Promise<StockRecord> {
  const result = await localDB.adjustStock({
    stockId: params.stockId,
    delta: params.delta,
    reason: params.reason,
    jobId: params.jobId ?? null,
    billNumber: params.billNumber ?? null,
    performedBy: params.performedBy ?? null,
  });
  return result.item as StockRecord;
}
