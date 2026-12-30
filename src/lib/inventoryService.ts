import { localDB, generateId } from "./localDB";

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

export interface InventoryDeductionResult {
  deducted: boolean;
  partName?: string;
  matchedItem?: StockRecord;
  previousQuantity?: number;
  newQuantity?: number;
  message?: string;
  skippedReason?: "already_deducted" | "no_part_detected" | "non_mobile_device";
}

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeText = (value?: string | null) =>
  (value || "").toLowerCase().trim().replace(/\s+/g, " ");

const tokenizeModel = (value: string) =>
  normalizeText(value)
    .split(/[\s,/|&-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

const hasWholePhrase = (haystack: string, needle: string): boolean => {
  if (!haystack || !needle) return false;
  const pattern = new RegExp(`(?:^|[\\s,/|&-]+)${escapeRegex(needle)}(?:$|[\\s,/|&-]+)`, "i");
  return pattern.test(haystack);
};

/**
 * Detect what hardware part was replaced from customer complaint text.
 * Uses word-boundary / phrase matching so words like "mic", "diagnostic",
 * or "accident" do not falsely match "IC" or "CC".
 */
export function detectReplacedPart(complaint: string): string | null {
  if (!complaint) return null;
  const c = normalizeText(complaint);

  if (/\b(display|screen|folder|combo|touch|lcd|oled)\b/i.test(c)) {
    return "Display";
  }

  if (/\b(battery|batteries)\b/i.test(c)) {
    return "Battery";
  }

  if (/\b(cc|charging\s*board|charging\s*port|sub\s*board|type[\s-]*c\s*port)\b/i.test(c)) {
    return "CC";
  }

  if (/\bcamera\b/i.test(c)) {
    return "Camera";
  }

  if (/\b(speaker|ringer|earpiece)\b/i.test(c)) {
    return "Speaker";
  }

  if (/\b(ic|charging\s*ic|power\s*ic|audio\s*ic|display\s*ic|network\s*ic)\b/i.test(c)) {
    return "IC";
  }

  return null;
}

/**
 * Score a candidate stock item for a service job.
 * Returns 0 if the item does not match the required part or device model.
 */
export function scoreStockCandidate(
  stock: StockRecord,
  params: {
    partName: string;
    brandLower: string;
    modelLower: string;
    fullModel: string;
    supplierLower: string;
  }
): number {
  if (!stock.item || normalizeText(stock.item) !== normalizeText(params.partName)) {
    return 0;
  }

  // Supplier is a PREFERENCE, not a hard filter: when the requested supplier has
  // no matching row we still deduct from the same part/model held under another
  // vendor (scored lower via supplierBonus below) instead of fabricating a
  // phantom -1 shortage row alongside real stock.
  const stockSupplier = normalizeText(stock.buyed_from);

  const stockModel = normalizeText(stock.supported_model);
  let modelScore = 0;

  if (!stockModel || stockModel === "general") {
    // Only match generic/unspecified rows when the job itself has no model
    if (!params.modelLower && !params.fullModel) {
      modelScore = 100;
    } else {
      return 0;
    }
  } else {
    const variants = stockModel
      .split(/[,/|&]+/)
      .map((v) => v.trim())
      .filter(Boolean);

    if (params.fullModel && stockModel === params.fullModel) {
      modelScore = 1000;
    } else if (params.fullModel && variants.includes(params.fullModel)) {
      modelScore = 950;
    } else if (params.modelLower && stockModel === params.modelLower) {
      modelScore = 900;
    } else if (params.modelLower && variants.includes(params.modelLower)) {
      modelScore = 850;
    } else if (
      params.fullModel &&
      (hasWholePhrase(params.fullModel, stockModel) || hasWholePhrase(stockModel, params.fullModel))
    ) {
      modelScore = 800;
    } else if (
      params.modelLower &&
      (hasWholePhrase(params.modelLower, stockModel) || hasWholePhrase(stockModel, params.modelLower))
    ) {
      modelScore = 700;
    } else if (params.modelLower) {
      const modelTokens = tokenizeModel(params.modelLower);
      const stockTokens = tokenizeModel(stockModel);
      const digitTokens = modelTokens.filter((t) => /\d/.test(t));

      if (digitTokens.length > 0) {
        // Require every numbered model token (e.g. "15", "a51", "s21") to match
        const allDigitsMatch = digitTokens.every((dt) => stockTokens.includes(dt));
        if (allDigitsMatch) {
          modelScore = 600;
        }
      } else if (modelTokens.length > 0 && modelTokens.every((t) => stockTokens.includes(t))) {
        modelScore = 600;
      }
    }
  }

  if (modelScore === 0) {
    return 0;
  }

  // Prioritize positive on-hand stock over empty/negative rows
  const inStockBonus = Number(stock.quantity) > 0 ? 100 : 0;
  const supplierBonus =
    params.supplierLower && stockSupplier === params.supplierLower ? 30 : 0;

  return modelScore + inStockBonus + supplierBonus;
}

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

/**
 * Deduct 1 unit from inventory for a delivered service job.
 * Enforces job-level idempotency via `inventory_deducted`.
 */
export async function deductInventoryForJob(job: {
  id?: string;
  bill_number?: string;
  brand?: string;
  model?: string;
  complaint?: string;
  spare_part_supplier?: string;
  device_type?: string;
  displayChanged?: boolean;
  inventory_deducted?: boolean;
  performed_by?: string;
}): Promise<InventoryDeductionResult> {
  if (job.inventory_deducted === true) {
    return {
      deducted: false,
      skippedReason: "already_deducted",
      message: "Inventory was already deducted for this ticket.",
    };
  }

  let partName: string | null = null;

  // Explicit display toggle overrides complaint text for Display parts
  if (job.displayChanged === true) {
    partName = "Display";
  } else if (job.device_type && job.device_type !== "Mobile") {
    // Non-mobile repairs do not auto-deduct mobile spare stock unless explicitly flagged
    return {
      deducted: false,
      skippedReason: "non_mobile_device",
    };
  } else if (job.displayChanged === false) {
    const detected = detectReplacedPart(job.complaint || "");
    partName = detected === "Display" ? null : detected;
  } else {
    partName = detectReplacedPart(job.complaint || "");
  }

  if (!partName) {
    return {
      deducted: false,
      skippedReason: "no_part_detected",
    };
  }

  const stocks = (await localDB.stock.getAll()) as StockRecord[];
  const brandLower = normalizeText(job.brand);
  const modelLower = normalizeText(job.model);
  const fullModel = `${brandLower} ${modelLower}`.trim();
  const supplier = (job.spare_part_supplier || "").trim();
  const supplierLower = normalizeText(supplier);

  let bestMatch: StockRecord | null = null;
  let bestScore = 0;

  for (const s of stocks) {
    const score = scoreStockCandidate(s, {
      partName,
      brandLower,
      modelLower,
      fullModel,
      supplierLower,
    });
    if (score > bestScore) {
      bestScore = score;
      bestMatch = s;
    }
  }

  const now = new Date().toISOString();

  if (bestMatch) {
    const previousQuantity = Number(bestMatch.quantity) || 0;
    const updatedStock = await adjustStockWithLog({
      stockId: bestMatch.id,
      delta: -1,
      reason: "Service Job Delivery",
      jobId: job.id || null,
      billNumber: job.bill_number || null,
      performedBy: job.performed_by || null,
    });
    const newQuantity = Number(updatedStock?.quantity ?? previousQuantity - 1);

    return {
      deducted: true,
      partName,
      matchedItem: updatedStock,
      previousQuantity,
      newQuantity,
      message: `1 ${partName} deducted for ${bestMatch.supported_model || fullModel} (${bestMatch.buyed_from || "Inventory"}). Remaining: ${newQuantity}`,
    };
  }

  // No matching stock item exists yet — create a tracked -1 entry so shortage is visible
  const newStock: StockRecord = {
    id: generateId(),
    item: partName,
    buyed_from: supplier || "Local",
    quantity: -1,
    supported_model:
      `${(job.brand || "").trim()} ${(job.model || "").trim()}`.trim() || "General",
    box_no: "",
    min_stock_level: 2,
    cost_price: 0,
    created_at: now,
    updated_at: now,
  };

  const inserted = (await localDB.stock.insert(newStock)) as StockRecord;

  // Best-effort audit movement for the initial -1 shortage creation
  try {
    await localDB.stock_movements.insert({
      id: generateId(),
      stock_id: inserted?.id || newStock.id,
      job_id: job.id || null,
      bill_number: job.bill_number || null,
      part_name: partName,
      supported_model: newStock.supported_model,
      supplier: newStock.buyed_from,
      delta: -1,
      previous_quantity: 0,
      new_quantity: -1,
      reason: "Auto-tracked Shortage on Delivery",
      performed_by: job.performed_by || null,
      created_at: now,
    });
  } catch {
    // Ignore if stock_movements table hasn't been migrated yet
  }

  return {
    deducted: true,
    partName,
    matchedItem: inserted || newStock,
    previousQuantity: 0,
    newQuantity: -1,
    message: `1 ${partName} recorded as used for ${newStock.supported_model} (${newStock.buyed_from}, Stock alert: -1).`,
  };
}
