import { useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { localDB, generateId } from "@/lib/localDB";
import {
  adjustStockWithLog,
  findDuplicateStockItem,
  StockRecord,
} from "@/lib/inventoryService";
import { planStockImport, StockImportPlan, toStockCsv } from "@/lib/stockCsv";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";

import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  PlusCircle,
  Trash2,
  Search,
  Boxes,
  AlertTriangle,
  AlertOctagon,
  Box,
  Edit,
  Loader2,
  Check,
  Minus,
  Plus,
  History,
  PackageCheck,
  Download,
  Upload,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

type StockItem = StockRecord;

interface StockMovement {
  id: string;
  stock_id?: string | null;
  job_id?: string | null;
  bill_number?: string | null;
  part_name: string;
  supported_model?: string | null;
  supplier?: string | null;
  delta: number;
  previous_quantity: number;
  new_quantity: number;
  reason: string;
  performed_by?: string | null;
  created_at: string;
}

interface StockFormValues {
  quantity: number;
  supported_model: string;
  box_no: string;
  min_stock_level: number;
}

interface EditingStockState extends StockItem {
  originalQuantity: number;
  quantityDraft: string;
  minLevelDraft: string;
  costPriceDraft: string;
}

type HealthFilter = "ALL" | "IN_STOCK" | "LOW_STOCK" | "SHORTAGE";

const PART_TYPES = ["Display", "CC", "Battery", "IC", "Camera", "Speaker"];
const SUPPLIERS = ["Kaveri", "Surya", "Bangalore", "Cell Care", "Local"];
// The add form no longer asks for these
const NEW_ITEM_CATEGORY = "Display";
const NEW_ITEM_SUPPLIER = "Local";
const EMPTY_FORM: StockFormValues = { quantity: 1, supported_model: "", box_no: "", min_stock_level: 2 };

export default function Stock() {
  const { toast } = useToast();
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const operatorName = profile?.full_name || "Admin";

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [supplierFilter, setSupplierFilter] = useState("ALL");
  const [boxFilter, setBoxFilter] = useState("ALL");
  const [healthFilter, setHealthFilter] = useState<HealthFilter>("ALL");
  const [activeTab, setActiveTab] = useState<"catalog" | "history">("catalog");

  const [isAddOpen, setIsAddOpen] = useState(false);

  const [editingItem, setEditingItem] = useState<EditingStockState | null>(null);
  const [editCustomPartMode, setEditCustomPartMode] = useState(false);
  const [editCustomSupplierMode, setEditCustomSupplierMode] = useState(false);
  const [adjustingId, setAdjustingId] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<StockFormValues>({ defaultValues: EMPTY_FORM });

  const { data: stocks = [], isLoading } = useQuery({
    queryKey: ["stocks"],
    queryFn: async () => {
      const data = await localDB.stock.getAll();
      return (data as StockItem[]).sort((a, b) => {
        if (!a.created_at || !b.created_at) return 0;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    },
  });

  const { data: movements = [], isLoading: loadingMovements } = useQuery({
    queryKey: ["stockMovements"],
    queryFn: async () => {
      const data = await localDB.stock_movements.getAll();
      return (data as StockMovement[]).sort((a, b) => {
        if (!a.created_at || !b.created_at) return 0;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    },
  });

  const addStockMutation = useMutation({
    mutationFn: async (values: StockFormValues) => {
      const itemName = NEW_ITEM_CATEGORY;
      const supplierName = NEW_ITEM_SUPPLIER;
      const modelName = (values.supported_model || "").trim();
      const boxNo = (values.box_no || "").trim();
      const parsedQty = Number(values.quantity);
      const addedQty = Number.isFinite(parsedQty) ? Math.max(1, Math.trunc(parsedQty)) : 1;
      const parsedMin = Number(values.min_stock_level);
      const minLevel = Number.isFinite(parsedMin) ? Math.max(0, Math.trunc(parsedMin)) : 2;
      const currentStocks = (await localDB.stock.getAll()) as StockItem[];
      const sameVendor = currentStocks.map((s) => ({ ...s, buyed_from: supplierName }));
      const existing = findDuplicateStockItem(sameVendor, {
        item: itemName,
        buyed_from: supplierName,
        supported_model: modelName,
        box_no: boxNo,
      });

      if (existing) {
        const updated = await adjustStockWithLog({
          stockId: existing.id,
          delta: addedQty,
          reason: "Restock (Merged Add)",
          performedBy: operatorName,
        });
        return { merged: true, item: updated, addedQty };
      }

      const now = new Date().toISOString();
      const newStock: StockItem = {
        id: generateId(),
        item: itemName,
        buyed_from: supplierName,
        quantity: addedQty,
        supported_model: modelName,
        box_no: boxNo,
        min_stock_level: minLevel,
        cost_price: 0,
        created_at: now,
        updated_at: now,
      };

      const inserted = (await localDB.stock.insert(newStock)) as StockItem;

      try {
        await localDB.stock_movements.insert({
          id: generateId(),
          stock_id: inserted?.id || newStock.id,
          part_name: itemName,
          supported_model: modelName || null,
          supplier: supplierName,
          delta: addedQty,
          previous_quantity: 0,
          new_quantity: addedQty,
          reason: "Initial Stock Added",
          performed_by: operatorName,
          created_at: now,
        });
      } catch {
        // Ignore if stock_movements table hasn't been created yet
      }

      return { merged: false, item: inserted || newStock, addedQty };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["stocks"] });
      queryClient.invalidateQueries({ queryKey: ["stockMovements"] });
      toast({
        title: result.merged ? "Existing Stock Incremented" : "Stock Added",
        description: result.merged
          ? `Added +${result.addedQty} unit(s) to ${result.item.item}${result.item.supported_model ? ` (${result.item.supported_model})` : ""}.`
          : "The item has been added to inventory.",
      });
      setIsAddOpen(false);
      reset(EMPTY_FORM);
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Operation Failed",
        description: err?.message || "Could not save inventory item.",
      });
    },
  });

  const deleteStockMutation = useMutation({
    mutationFn: async (id: string) => {
      await localDB.stock.delete(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stocks"] });
      queryClient.invalidateQueries({ queryKey: ["stockMovements"] });
      toast({
        title: "Stock Removed",
        description: "The item has been deleted from inventory.",
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Delete Failed",
        description: err?.message || "Failed to delete item.",
      });
    },
  });

  const updateStockMutation = useMutation({
    mutationFn: async (updatedItem: EditingStockState) => {
      const itemName = updatedItem.item.trim();
      if (!itemName) {
        throw new Error("Part type cannot be empty.");
      }

      const parsedQty =
        updatedItem.quantityDraft.trim() === ""
          ? updatedItem.originalQuantity
          : Number(updatedItem.quantityDraft);
      if (!Number.isFinite(parsedQty)) {
        throw new Error("Enter a valid stock quantity.");
      }
      let targetQty = Math.trunc(parsedQty);
      // Prevent setting a NEW negative on-hand via raw entry, while leaving an
      // unchanged tracked -1 shortage row intact (metadata-only edits).
      const originalQty = Math.trunc(Number(updatedItem.originalQuantity) || 0);
      if (targetQty < 0 && targetQty !== originalQty) {
        targetQty = 0;
      }

      const parsedMin =
        updatedItem.minLevelDraft.trim() === ""
          ? 2
          : Number(updatedItem.minLevelDraft);
      const minLevel = Number.isFinite(parsedMin)
        ? Math.max(0, Math.trunc(parsedMin))
        : 2;

      const parsedCost =
        updatedItem.costPriceDraft.trim() === ""
          ? 0
          : Number(updatedItem.costPriceDraft);
      const costPrice = Number.isFinite(parsedCost) ? Math.max(0, parsedCost) : 0;

      await localDB.stock.update(updatedItem.id, {
        item: itemName,
        buyed_from: (updatedItem.buyed_from || "Local").trim() || "Local",
        supported_model: (updatedItem.supported_model || "").trim(),
        box_no: (updatedItem.box_no || "").trim(),
        min_stock_level: minLevel,
        cost_price: costPrice,
        notes: (updatedItem.notes || "").trim() || null,
      });

      if (targetQty !== updatedItem.originalQuantity) {
        const freshRow = localDB.stock.getById
          ? await localDB.stock.getById(updatedItem.id)
          : null;
        const currentDbQty = freshRow
          ? Number(freshRow.quantity) || 0
          : updatedItem.originalQuantity;
        const delta = targetQty - currentDbQty;

        if (delta !== 0) {
          await adjustStockWithLog({
            stockId: updatedItem.id,
            delta,
            reason: "Manual Stock Edit",
            performedBy: operatorName,
          });
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stocks"] });
      queryClient.invalidateQueries({ queryKey: ["stockMovements"] });
      toast({
        title: "Stock Updated",
        description: "Inventory item details saved successfully.",
      });
      setEditingItem(null);
      setEditCustomPartMode(false);
      setEditCustomSupplierMode(false);
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Update Failed",
        description: err?.message || "Failed to update inventory item.",
      });
    },
  });

  const quickAdjustMutation = useMutation({
    mutationFn: async ({ item, delta }: { item: StockItem; delta: number }) => {
      setAdjustingId(item.id);
      return await adjustStockWithLog({
        stockId: item.id,
        delta,
        reason: delta > 0 ? "Quick Restock (+1)" : "Quick Issue (-1)",
        performedBy: operatorName,
      });
    },
    onSuccess: (updated, vars) => {
      queryClient.invalidateQueries({ queryKey: ["stocks"] });
      queryClient.invalidateQueries({ queryKey: ["stockMovements"] });
      toast({
        title: vars.delta > 0 ? "Stock Incremented" : "Stock Decremented",
        description: `${updated.item}${updated.supported_model ? ` (${updated.supported_model})` : ""}: ${updated.quantity} in stock.`,
      });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Adjustment Failed",
        description: err?.message || "Could not adjust stock quantity.",
      });
    },
    onSettled: () => {
      setAdjustingId(null);
    },
  });

  const fileInput = useRef<HTMLInputElement>(null);
  const [importPlan, setImportPlan] = useState<StockImportPlan | null>(null);

  const handleExport = () => {
    // Leading BOM so Excel reads the file as UTF-8
    const blob = new Blob(["\uFEFF" + toStockCsv(stocks)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `stock-${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow choosing the same file again
    if (!file) return;
    try {
      const current = (await localDB.stock.getAll()) as StockItem[];
      setImportPlan(planStockImport(await file.text(), current));
    } catch (err: any) {
      toast({ variant: "destructive", title: "Import Failed", description: err?.message || "Could not read the file." });
    }
  };

  const importMutation = useMutation({
    mutationFn: async (plan: StockImportPlan) => {
      for (const row of plan.adds) {
        const now = new Date().toISOString();
        const id = generateId();
        await localDB.stock.insert({ ...row, id, created_at: now, updated_at: now });
        try {
          await localDB.stock_movements.insert({
            id: generateId(), stock_id: id, part_name: row.item, supported_model: row.supported_model || null,
            supplier: row.buyed_from, delta: row.quantity, previous_quantity: 0, new_quantity: row.quantity,
            reason: "Imported from CSV", performed_by: operatorName, created_at: now,
          });
        } catch {
          // Ignore if stock_movements table hasn't been created yet
        }
      }
      for (const { id, fields, quantity } of plan.updates) {
        if (Object.keys(fields).length > 0) await localDB.stock.update(id, fields);
        if (quantity !== undefined) {
          const fresh = await localDB.stock.getById(id);
          const delta = quantity - (Number(fresh?.quantity) || 0);
          if (delta !== 0) {
            await adjustStockWithLog({ stockId: id, delta, reason: "Imported from CSV", performedBy: operatorName });
          }
        }
      }
    },
    onSuccess: (_, plan) => {
      toast({ title: "Import Complete", description: `${plan.adds.length} added, ${plan.updates.length} updated.` });
    },
    onError: (err: any) => {
      toast({
        variant: "destructive",
        title: "Import Stopped",
        description: `${err?.message || "Could not save."} Some rows may already be saved; import the same file again to finish.`,
      });
    },
    onSettled: () => {
      setImportPlan(null);
      queryClient.invalidateQueries({ queryKey: ["stocks"] });
      queryClient.invalidateQueries({ queryKey: ["stockMovements"] });
    },
  });

  const handleDelete = (id: string, item: string, model?: string) => {
    const label = model ? `${item} (${model})` : item;
    if (window.confirm(`Are you sure you want to remove "${label}" from inventory?`)) {
      deleteStockMutation.mutate(id);
    }
  };

  const openEditModal = (item: StockItem) => {
    const isStandardPart = PART_TYPES.includes(item.item);
    const isStandardSupplier = SUPPLIERS.includes(item.buyed_from || "Local");
    const qty = Number(item.quantity) || 0;
    const minLevel = item.min_stock_level ?? 2;
    const costPrice = item.cost_price ?? 0;
    setEditCustomPartMode(!isStandardPart);
    setEditCustomSupplierMode(!isStandardSupplier);
    setEditingItem({
      ...item,
      min_stock_level: minLevel,
      cost_price: costPrice,
      notes: item.notes || "",
      originalQuantity: qty,
      quantityDraft: String(qty),
      minLevelDraft: String(minLevel),
      costPriceDraft: String(costPrice),
    });
  };

  const onSubmit = (data: StockFormValues) => {
    addStockMutation.mutate(data);
  };

  const allPartCategories = useMemo(() => {
    const dynamic = stocks.map((s) => s.item).filter(Boolean);
    return Array.from(new Set([...PART_TYPES, ...dynamic]));
  }, [stocks]);

  const allSuppliers = useMemo(() => {
    const dynamic = stocks.map((s) => s.buyed_from).filter(Boolean);
    return Array.from(new Set([...SUPPLIERS, ...dynamic]));
  }, [stocks]);

  const allBoxes = useMemo(() => {
    const dynamic = stocks
      .map((s) => (s.box_no || "").trim())
      .filter(Boolean);
    return Array.from(new Set(dynamic)).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
    );
  }, [stocks]);

  const stats = useMemo(() => {
    let onHandUnits = 0;
    let lowStockCount = 0;
    let shortageCount = 0;

    for (const s of stocks) {
      const qty = Number(s.quantity) || 0;
      const threshold = Math.max(0, Number(s.min_stock_level ?? 2));
      if (qty > 0) {
        onHandUnits += qty;
        if (qty <= threshold) {
          lowStockCount += 1;
        }
      } else {
        shortageCount += 1;
      }
    }

    return { onHandUnits, lowStockCount, shortageCount };
  }, [stocks]);

  const filteredStocks = useMemo(() => {
    const term = search.toLowerCase().trim();
    return stocks.filter((s) => {
      const qty = Number(s.quantity) || 0;
      const threshold = Math.max(0, Number(s.min_stock_level ?? 2));

      if (categoryFilter !== "ALL" && s.item !== categoryFilter) return false;
      if (supplierFilter !== "ALL" && (s.buyed_from || "Local") !== supplierFilter) {
        return false;
      }
      if (boxFilter !== "ALL" && (s.box_no || "").trim() !== boxFilter) {
        return false;
      }
      if (healthFilter === "IN_STOCK" && qty <= threshold) return false;
      if (healthFilter === "LOW_STOCK" && !(qty > 0 && qty <= threshold)) return false;
      if (healthFilter === "SHORTAGE" && qty > 0) return false;

      if (!term) return true;
      return (
        s.item?.toLowerCase().includes(term) ||
        s.buyed_from?.toLowerCase().includes(term) ||
        s.supported_model?.toLowerCase().includes(term) ||
        s.box_no?.toLowerCase().includes(term) ||
        s.notes?.toLowerCase().includes(term)
      );
    });
  }, [stocks, search, categoryFilter, supplierFilter, boxFilter, healthFilter]);

  const filteredMovements = useMemo(() => {
    const term = search.toLowerCase().trim();
    if (!term) return movements;
    return movements.filter(
      (m) =>
        m.part_name?.toLowerCase().includes(term) ||
        m.supported_model?.toLowerCase().includes(term) ||
        m.supplier?.toLowerCase().includes(term) ||
        m.reason?.toLowerCase().includes(term) ||
        m.bill_number?.toLowerCase().includes(term)
    );
  }, [movements, search]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/80 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-primary" />
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              Spare Parts & Inventory Management
            </h1>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track hardware spares, vendors, supported mobile models, storage bins, and stock movements.
          </p>
        </div>

        {/* Quick Inventory Health Badges (interactive filters) */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab("catalog");
              setHealthFilter("ALL");
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-card border border-border/80 shadow-xs text-xs font-semibold hover:border-primary/40 transition-colors"
          >
            <Boxes className="w-4 h-4 text-primary" />
            <span>On-Hand Units:</span>
            <span className="font-mono font-bold text-foreground">{stats.onHandUnits}</span>
          </button>

          {stats.lowStockCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveTab("catalog");
                setHealthFilter(healthFilter === "LOW_STOCK" ? "ALL" : "LOW_STOCK");
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                healthFilter === "LOW_STOCK"
                  ? "bg-amber-500/20 border-amber-500 text-amber-700 dark:text-amber-300"
                  : "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400 hover:bg-amber-500/15"
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Low Stock:</span>
              <span className="font-mono font-bold">{stats.lowStockCount}</span>
            </button>
          )}

          {stats.shortageCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveTab("catalog");
                setHealthFilter(healthFilter === "SHORTAGE" ? "ALL" : "SHORTAGE");
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                healthFilter === "SHORTAGE"
                  ? "bg-rose-500/20 border-rose-500 text-rose-700 dark:text-rose-300"
                  : "bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15"
              }`}
            >
              <AlertOctagon className="w-3.5 h-3.5" />
              <span>Out / Deficit:</span>
              <span className="font-mono font-bold">{stats.shortageCount}</span>
            </button>
          )}
        </div>
      </div>

      <div>
        {/* INVENTORY DATA TABLE & MOVEMENT HISTORY */}
        <div className="space-y-4">
          <Tabs
            value={activeTab}
            onValueChange={(val) => setActiveTab(val as "catalog" | "history")}
            className="w-full"
          >
            <Card className="cockpit-card rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-border/60 bg-muted/20 space-y-3">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <TabsList className="h-9 rounded-xl bg-background/80 border border-border/60">
                    <TabsTrigger value="catalog" className="text-xs font-bold gap-1.5 rounded-lg">
                      <PackageCheck className="w-3.5 h-3.5" />
                      Stock Catalog ({filteredStocks.length})
                    </TabsTrigger>
                    <TabsTrigger value="history" className="text-xs font-bold gap-1.5 rounded-lg">
                      <History className="w-3.5 h-3.5" />
                      Movement History ({filteredMovements.length})
                    </TabsTrigger>
                  </TabsList>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="absolute left-2.5 top-2 w-3.5 h-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Search item, vendor, model, bin..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="h-8 pl-8 text-xs rounded-xl bg-background"
                    />
                  </div>
                  <Button type="button" variant="outline" size="sm" onClick={handleExport} disabled={stocks.length === 0} className="h-8 gap-1.5 text-xs font-bold rounded-xl">
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()} className="h-8 gap-1.5 text-xs font-bold rounded-xl">
                    <Upload className="w-3.5 h-3.5" />
                    Import
                  </Button>
                  <input ref={fileInput} type="file" accept=".csv,text/csv" onChange={handleImportFile} className="hidden" aria-label="Import stock CSV file" />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setIsAddOpen(true)}
                    className="h-8 gap-1.5 text-xs font-bold rounded-xl whitespace-nowrap"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Add Inventory Item
                  </Button>
                  </div>
                </div>

                {activeTab === "catalog" && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      aria-label="Filter by part category"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-input bg-background text-[11px] font-semibold outline-none"
                    >
                      <option value="ALL">All Parts</option>
                      {allPartCategories.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter by vendor"
                      value={supplierFilter}
                      onChange={(e) => setSupplierFilter(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-input bg-background text-[11px] font-semibold outline-none"
                    >
                      <option value="ALL">All Vendors</option>
                      {allSuppliers.map((sup) => (
                        <option key={sup} value={sup}>
                          {sup}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter by storage box"
                      value={boxFilter}
                      onChange={(e) => setBoxFilter(e.target.value)}
                      className="h-8 px-2.5 rounded-lg border border-input bg-background text-[11px] font-semibold outline-none"
                    >
                      <option value="ALL">All Boxes</option>
                      {allBoxes.map((box) => (
                        <option key={box} value={box}>
                          {box}
                        </option>
                      ))}
                    </select>

                    <div className="flex flex-wrap items-center gap-1 ml-auto">
                      {(
                        [
                          { id: "ALL", label: "All" },
                          { id: "IN_STOCK", label: "Healthy" },
                          { id: "LOW_STOCK", label: "Low" },
                          { id: "SHORTAGE", label: "Out / Deficit" },
                        ] as const
                      ).map((pill) => (
                        <button
                          key={pill.id}
                          type="button"
                          onClick={() => setHealthFilter(pill.id)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                            healthFilter === pill.id
                              ? "bg-primary text-primary-foreground"
                              : "bg-background border border-border/60 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {pill.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <TabsContent value="catalog" className="m-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow className="border-b border-border/80 hover:bg-transparent">
                        <TableHead className="text-xs font-bold uppercase py-3.5">
                          Item Name
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5">
                          Vendor / Source
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5">
                          Supported Device
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5 text-center">
                          Bin / Box
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5 text-center">
                          In Stock
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5 text-center">
                          Action
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {isLoading ? (
                        Array.from({ length: 4 }).map((_, idx) => (
                          <TableRow key={idx}>
                            <TableCell colSpan={6} className="py-4">
                              <div className="h-6 rounded bg-muted/60 animate-pulse" />
                            </TableCell>
                          </TableRow>
                        ))
                      ) : filteredStocks.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={6}
                            className="py-12 text-center text-xs text-muted-foreground"
                          >
                            No inventory matches found.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredStocks.map((s) => {
                          const qty = Number(s.quantity) || 0;
                          const threshold = Math.max(0, Number(s.min_stock_level ?? 2));
                          const isBusy = adjustingId === s.id;
                          return (
                            <TableRow
                              key={s.id}
                              className="border-b border-border/40 hover:bg-muted/30 text-xs"
                            >
                              <TableCell className="font-bold text-foreground py-3.5">
                                <div className="flex items-center gap-2">
                                  <Box className="w-3.5 h-3.5 text-primary shrink-0" />
                                  <span>{s.item}</span>
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant="outline"
                                  className="font-mono text-[10px] px-1.5 py-0 bg-muted/60 text-muted-foreground"
                                >
                                  {s.buyed_from || "Local"}
                                </Badge>
                              </TableCell>
                              <TableCell className="font-medium text-foreground">
                                {s.supported_model || "-"}
                              </TableCell>
                              <TableCell className="text-center font-mono text-xs text-muted-foreground">
                                {s.box_no || "-"}
                              </TableCell>
                              <TableCell className="text-center">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={isBusy}
                                    aria-label={`Decrease stock for ${s.item} ${s.supported_model || ""}`.trim()}
                                    onClick={() =>
                                      quickAdjustMutation.mutate({ item: s, delta: -1 })
                                    }
                                    className="h-6 w-6 rounded-md text-muted-foreground hover:text-rose-500"
                                    title="Decrease by 1"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </Button>
                                  <Badge
                                    variant="outline"
                                    className={`font-mono text-xs font-bold px-2 py-0.5 min-w-[2.25rem] justify-center ${
                                      qty <= 0
                                        ? "bg-rose-500/10 text-rose-500 border-rose-500/20"
                                        : qty <= threshold
                                        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                                        : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                                    }`}
                                  >
                                    {qty}
                                  </Badge>
                                  <Button
                                    type="button"
                                    size="icon"
                                    variant="ghost"
                                    disabled={isBusy}
                                    aria-label={`Increase stock for ${s.item} ${s.supported_model || ""}`.trim()}
                                    onClick={() =>
                                      quickAdjustMutation.mutate({ item: s, delta: 1 })
                                    }
                                    className="h-6 w-6 rounded-md text-muted-foreground hover:text-emerald-600"
                                    title="Increase by 1"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </Button>
                                </div>
                              </TableCell>
                              <TableCell className="text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    onClick={() => openEditModal(s)}
                                    className="h-7 w-7 text-muted-foreground hover:text-primary rounded-lg"
                                    title="Edit Stock Item"
                                    aria-label={`Edit ${s.item} ${s.supported_model || ""}`.trim()}
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    onClick={() =>
                                      handleDelete(s.id, s.item, s.supported_model)
                                    }
                                    className="h-7 w-7 text-muted-foreground hover:text-rose-500 rounded-lg"
                                    title="Delete Item"
                                    aria-label={`Delete ${s.item} ${s.supported_model || ""}`.trim()}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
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
              </TabsContent>

              <TabsContent value="history" className="m-0">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow className="border-b border-border/80 hover:bg-transparent">
                        <TableHead className="text-xs font-bold uppercase py-3.5">
                          Part & Model
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5 text-center">
                          Delta
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5 text-center">
                          Qty Change
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5">
                          Reason / Ticket
                        </TableHead>
                        <TableHead className="text-xs font-bold uppercase py-3.5">
                          By / Date
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingMovements ? (
                        Array.from({ length: 4 }).map((_, idx) => (
                          <TableRow key={idx}>
                            <TableCell colSpan={5} className="py-4">
                              <div className="h-6 rounded bg-muted/60 animate-pulse" />
                            </TableCell>
                          </TableRow>
                        ))
                      ) : filteredMovements.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={5}
                            className="py-12 text-center text-xs text-muted-foreground"
                          >
                            No stock movement logs recorded yet.
                          </TableCell>
                        </TableRow>
                      ) : (
                        filteredMovements.map((m) => (
                          <TableRow
                            key={m.id}
                            className="border-b border-border/40 hover:bg-muted/30 text-xs"
                          >
                            <TableCell className="py-3">
                              <p className="font-bold text-foreground">{m.part_name}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {m.supported_model || "General"} • {m.supplier || "Local"}
                              </p>
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge
                                variant="outline"
                                className={`font-mono font-bold text-xs ${
                                  m.delta > 0
                                    ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                                    : "bg-rose-500/10 text-rose-500 border-rose-500/20"
                                }`}
                              >
                                {m.delta > 0 ? `+${m.delta}` : m.delta}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center font-mono text-xs text-muted-foreground">
                              {m.previous_quantity} →{" "}
                              <span className="font-bold text-foreground">
                                {m.new_quantity}
                              </span>
                            </TableCell>
                            <TableCell>
                              <p className="font-medium text-foreground">{m.reason}</p>
                              {m.bill_number && (
                                <p className="text-[10px] font-mono text-primary">
                                  Bill #{m.bill_number}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className="text-[11px] text-muted-foreground">
                              <p className="font-medium text-foreground">
                                {m.performed_by || "System"}
                              </p>
                              <p className="font-mono">
                                {m.created_at
                                  ? new Date(m.created_at).toLocaleString()
                                  : "-"}
                              </p>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </TabsContent>
            </Card>
          </Tabs>
        </div>
      </div>

      {/* Import preview: nothing is saved until confirmed */}
      <Dialog open={!!importPlan} onOpenChange={(open) => !open && !importMutation.isPending && setImportPlan(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Import Stock</DialogTitle>
          </DialogHeader>
          {importPlan && (
            <div className="space-y-3 text-sm">
              <p><strong>{importPlan.adds.length}</strong> new, <strong>{importPlan.updates.length}</strong> to update, <strong>{importPlan.unchanged}</strong> unchanged.</p>
              <p className="text-xs text-muted-foreground">Quantities in the file replace the current ones. Items not in the file are kept.</p>
              {importPlan.errors.length > 0 && (
                <div className="max-h-40 overflow-y-auto rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-600">
                  <p className="font-bold">{importPlan.errors.length} problem(s), these rows will be skipped:</p>
                  {importPlan.errors.map((e) => <p key={e}>{e}</p>)}
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setImportPlan(null)} disabled={importMutation.isPending}>Cancel</Button>
            <Button
              type="button"
              onClick={() => importPlan && importMutation.mutate(importPlan)}
              disabled={importMutation.isPending || !importPlan || importPlan.adds.length + importPlan.updates.length === 0}
            >
              {importMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Inventory Item Dialog */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Add Inventory Item</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                {/* Quantity & Low-Stock Threshold */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold block mb-1 text-foreground">
                      Quantity <span className="text-rose-500">*</span>
                    </label>
                    <Input
                      type="number"
                      step={1}
                      {...register("quantity", {
                        required: "Quantity is required",
                        min: { value: 1, message: "Minimum 1" },
                        valueAsNumber: true,
                      })}
                      placeholder="1"
                      className="h-10 text-xs font-mono font-bold rounded-xl"
                    />
                    {errors.quantity && (
                      <p className="text-[10px] text-rose-500 mt-1">
                        {errors.quantity.message}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-semibold block mb-1 text-foreground">
                      Low Alert At
                    </label>
                    <Input
                      type="number"
                      step={1}
                      min={0}
                      {...register("min_stock_level", { min: 0, valueAsNumber: true })}
                      placeholder="2"
                      className="h-10 text-xs font-mono font-bold rounded-xl"
                    />
                  </div>
                </div>

                {/* Supported Model */}
                <div>
                  <label className="text-xs font-semibold block mb-1 text-foreground">
                    Compatible Device Model
                  </label>
                  <Input
                    {...register("supported_model")}
                    placeholder="e.g. iPhone 13, Galaxy S21"
                    className="h-10 text-xs rounded-xl font-medium"
                  />
                </div>

                {/* Box / Bin Location */}
                  <div>
                    <label className="text-xs font-semibold block mb-1 text-foreground">
                      Storage Box / Bin #
                    </label>
                    <Input
                      {...register("box_no")}
                      placeholder="e.g. Box A-3"
                      className="h-10 text-xs rounded-xl font-mono"
                    />
                  </div>

                <Button
                  type="submit"
                  disabled={addStockMutation.isPending}
                  className="w-full h-11 text-xs font-bold uppercase tracking-wider rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white shadow-md shadow-blue-500/20"
                >
                  {addStockMutation.isPending ? (
                    <span className="flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" /> Saving...
                    </span>
                  ) : (
                    "Save to Inventory"
                  )}
                </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Stock Item Modal Dialog */}
      {editingItem && (
        <Dialog
          open={!!editingItem}
          onOpenChange={(open) => {
            if (!open) {
              setEditingItem(null);
              setEditCustomPartMode(false);
              setEditCustomSupplierMode(false);
            }
          }}
        >
          <DialogContent className="sm:max-w-md rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-base font-black uppercase tracking-tight flex items-center gap-2">
                <Edit className="w-4 h-4 text-primary" /> Update Stock Item
              </DialogTitle>
            </DialogHeader>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (editingItem) {
                  updateStockMutation.mutate(editingItem);
                }
              }}
              className="space-y-4 pt-2"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Part Type
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const nextCustom = !editCustomPartMode;
                      if (!nextCustom && !editingItem.item.trim()) {
                        setEditingItem({ ...editingItem, item: PART_TYPES[0] });
                      }
                      setEditCustomPartMode(nextCustom);
                    }}
                    className="text-[10px] font-bold text-primary hover:underline"
                  >
                    {editCustomPartMode ? "Use Preset List" : "Enter Custom"}
                  </button>
                </div>
                {editCustomPartMode ? (
                  <Input
                    value={editingItem.item}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, item: e.target.value })
                    }
                    placeholder="Custom part category"
                    className="h-10 text-xs rounded-xl"
                  />
                ) : (
                  <select
                    value={editingItem.item}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, item: e.target.value })
                    }
                    className="w-full h-10 px-3 text-xs font-semibold rounded-xl border border-input bg-background"
                  >
                    {Array.from(
                      new Set([
                        ...allPartCategories,
                        ...(editingItem.item.trim() ? [editingItem.item.trim()] : []),
                      ])
                    ).map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                    Supplier / Source
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const nextCustom = !editCustomSupplierMode;
                      if (!nextCustom && !(editingItem.buyed_from || "").trim()) {
                        setEditingItem({ ...editingItem, buyed_from: SUPPLIERS[0] });
                      }
                      setEditCustomSupplierMode(nextCustom);
                    }}
                    className="text-[10px] font-bold text-primary hover:underline"
                  >
                    {editCustomSupplierMode ? "Use Preset List" : "Enter Custom"}
                  </button>
                </div>
                {editCustomSupplierMode ? (
                  <Input
                    value={editingItem.buyed_from || ""}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, buyed_from: e.target.value })
                    }
                    placeholder="Custom vendor name"
                    className="h-10 text-xs rounded-xl"
                  />
                ) : (
                  <select
                    value={editingItem.buyed_from || "Local"}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, buyed_from: e.target.value })
                    }
                    className="w-full h-10 px-3 text-xs font-semibold rounded-xl border border-input bg-background"
                  >
                    {Array.from(
                      new Set([
                        ...allSuppliers,
                        ...((editingItem.buyed_from || "").trim()
                          ? [(editingItem.buyed_from || "").trim()]
                          : []),
                      ])
                    ).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1.5">
                  Supported Model
                </label>
                <Input
                  value={editingItem.supported_model || ""}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, supported_model: e.target.value })
                  }
                  placeholder="e.g. Redmi Note 10 Pro, iPhone 11"
                  className="h-10 text-xs rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1.5">
                    Box / Bin No
                  </label>
                  <Input
                    value={editingItem.box_no || ""}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, box_no: e.target.value })
                    }
                    placeholder="e.g. B-04"
                    className="h-10 text-xs font-mono rounded-xl"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1.5">
                    Units in Stock
                  </label>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-10 w-10 shrink-0 rounded-xl"
                      onClick={() => {
                        const current = Math.trunc(Number(editingItem.quantityDraft) || 0);
                        const next = current > 0 ? current - 1 : current;
                        setEditingItem({
                          ...editingItem,
                          quantityDraft: String(next),
                        });
                      }}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </Button>
                    <Input
                      type="number"
                      step={1}
                      value={editingItem.quantityDraft}
                      onChange={(e) =>
                        setEditingItem({
                          ...editingItem,
                          quantityDraft: e.target.value,
                        })
                      }
                      className="h-10 text-xs font-mono font-bold text-center rounded-xl"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-10 w-10 shrink-0 rounded-xl"
                      onClick={() => {
                        const current = Math.trunc(Number(editingItem.quantityDraft) || 0);
                        setEditingItem({
                          ...editingItem,
                          quantityDraft: String(current + 1),
                        });
                      }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1.5">
                    Low Alert Threshold
                  </label>
                  <Input
                    type="number"
                    min="0"
                    step={1}
                    value={editingItem.minLevelDraft}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        minLevelDraft: e.target.value,
                      })
                    }
                    className="h-10 text-xs font-mono rounded-xl"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1.5">
                    Unit Cost (₹)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={editingItem.costPriceDraft}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        costPriceDraft: e.target.value,
                      })
                    }
                    className="h-10 text-xs font-mono rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-1.5">
                  Notes
                </label>
                <Input
                  value={editingItem.notes || ""}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, notes: e.target.value })
                  }
                  placeholder="Optional quality / compatibility note"
                  className="h-10 text-xs rounded-xl"
                />
              </div>

              <DialogFooter className="pt-3 gap-2 sm:gap-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingItem(null)}
                  className="h-10 text-xs rounded-xl"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={updateStockMutation.isPending}
                  className="h-10 px-5 text-xs font-bold gap-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground shadow-md shadow-primary/20"
                >
                  {updateStockMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Check className="w-4 h-4" />
                  )}
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
