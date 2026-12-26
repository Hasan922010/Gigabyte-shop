import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Camera, Download, Loader2, Plus, Search, Trash2, Upload } from "lucide-react";
import { productsApi, salesApi, warehouseApi } from "../../api/endpoints";
import { BarcodeScannerModal } from "../../components/BarcodeScannerModal";
import { QuickCounterpartyModal, QuickProductModal } from "../../components/QuickCreateModals";
import { NumericInput } from "../../components/ui/NumericInput";
import { ReferenceSelect } from "../../components/ui/ReferenceSelect";
import { toast } from "../../store/useToastStore";
import type { Product, Warehouse, WarehouseDocType, WarehouseDocument } from "../../types";
import { formatUsd, formatUzs } from "../../utils/format";
import { parseXlsx } from "../../utils/xlsx";
import {
  downloadInitialBalanceTemplate,
  parseInitialBalanceRows,
  type InitialBalanceParseResult,
} from "./initialBalanceImport";
import {
  InitialBalanceImportModal,
  type AppliedInitialBalanceItem,
  type InitialBalanceApplyMode,
} from "./InitialBalanceImportModal";

interface DraftDocItem {
  product: string;
  quantity: string;
  price_usd: string;
  selling_price_usd: string;
  serialsText: string;
}

interface InitialBalanceRow {
  quantity: string;
  price_usd: string;
  selling_price_usd: string;
  serialsText: string;
}

const IB_PAGE_SIZE = 50;

interface WarehouseDocFormProps {
  initialDocType: WarehouseDocType;
  editingDoc?: WarehouseDocument | null;
  defaultWarehouseId: number | null;
  warehouses: Warehouse[];
  products: Product[];
  productsLoading: boolean;
  shopRate: number;
  onClose: () => void;
}

export const WarehouseDocForm: React.FC<WarehouseDocFormProps> = ({
  initialDocType,
  editingDoc = null,
  defaultWarehouseId,
  warehouses,
  products,
  productsLoading,
  shopRate,
  onClose,
}) => {
  const isEditing = Boolean(editingDoc);
  const isEditingPosted = editingDoc?.status === "POSTED";
  const queryClient = useQueryClient();
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const [docNumber, setDocNumber] = useState(
    () => editingDoc?.doc_number ?? `DOC-${Date.now().toString().slice(-6)}`
  );
  const [docType, setDocType] = useState<WarehouseDocType>(
    editingDoc?.doc_type ?? initialDocType
  );
  const [srcWh, setSrcWh] = useState<string>(
    editingDoc?.source_warehouse ? String(editingDoc.source_warehouse) : ""
  );
  const [dstWh, setDstWh] = useState<string>(
    editingDoc?.target_warehouse
      ? String(editingDoc.target_warehouse)
      : defaultWarehouseId
        ? String(defaultWarehouseId)
        : warehouses[0]
          ? String(warehouses[0].id)
          : ""
  );
  const [supplierId, setSupplierId] = useState<string>(
    editingDoc?.supplier ? String(editingDoc.supplier) : ""
  );
  const [scanCode, setScanCode] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [quickSupplierOpen, setQuickSupplierOpen] = useState(false);
  const [quickProductRowIdx, setQuickProductRowIdx] = useState<number | "IB" | null>(null);
  const [docItems, setDocItems] = useState<DraftDocItem[]>(() => {
    if (editingDoc && editingDoc.doc_type !== "INITIAL_BALANCE" && editingDoc.items.length > 0) {
      return editingDoc.items.map((it) => ({
        product: String(it.product),
        quantity: String(it.quantity),
        price_usd: it.price_usd ?? "0.00",
        selling_price_usd: it.selling_price_usd ?? "",
        serialsText: (it.serial_numbers ?? []).join(", "),
      }));
    }
    return [{ product: "", quantity: "1", price_usd: "0.00", selling_price_usd: "", serialsText: "" }];
  });

  const [ibRows, setIbRows] = useState<Record<number, InitialBalanceRow>>(() => {
    if (editingDoc && editingDoc.doc_type === "INITIAL_BALANCE") {
      const seeded: Record<number, InitialBalanceRow> = {};
      for (const it of editingDoc.items) {
        seeded[it.product] = {
          quantity: String(it.quantity),
          price_usd: it.price_usd ?? "0.00",
          selling_price_usd: it.selling_price_usd ?? "",
          serialsText: (it.serial_numbers ?? []).join(", "),
        };
      }
      return seeded;
    }
    return {};
  });
  const [ibSearch, setIbSearch] = useState("");
  const [ibOnlyFilled, setIbOnlyFilled] = useState(false);
  const [ibPage, setIbPage] = useState(1);
  const [parsingXlsx, setParsingXlsx] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    result: InitialBalanceParseResult;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers", ""],
    queryFn: () => salesApi.suppliers(""),
  });

  const { data: allTargetStock = [] } = useQuery({
    queryKey: ["stock", dstWh ? Number(dstWh) : undefined, ""],
    queryFn: () => warehouseApi.stock(dstWh ? Number(dstWh) : undefined, ""),
    enabled: docType === "INITIAL_BALANCE" && Boolean(dstWh),
  });

  const targetStockByProduct = useMemo(
    () => new Map(allTargetStock.map((s) => [s.product, s.quantity])),
    [allTargetStock]
  );

  useEffect(() => {
    if (docType !== "INITIAL_BALANCE" || products.length === 0) return;
    setIbRows((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const p of products) {
        if (!next[p.id]) {
          next[p.id] = {
            quantity: "0",
            price_usd: p.cost_price_usd ?? "0.00",
            selling_price_usd: p.selling_price_usd ?? "0.00",
            serialsText: "",
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [docType, products]);

  const updateIbRow = (productId: number, patch: Partial<InitialBalanceRow>) => {
    setIbRows((prev) => ({
      ...prev,
      [productId]: {
        quantity: prev[productId]?.quantity ?? "0",
        price_usd: prev[productId]?.price_usd ?? "0.00",
        selling_price_usd: prev[productId]?.selling_price_usd ?? "0.00",
        serialsText: prev[productId]?.serialsText ?? "",
        ...patch,
      },
    }));
  };

  const filteredIbProducts = useMemo(() => {
    const q = ibSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (ibOnlyFilled && Number(ibRows[p.id]?.quantity || 0) <= 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || "").toLowerCase().includes(q) ||
        (p.category_name || "").toLowerCase().includes(q)
      );
    });
  }, [products, ibSearch, ibOnlyFilled, ibRows]);

  const ibTotalPages = Math.max(1, Math.ceil(filteredIbProducts.length / IB_PAGE_SIZE));
  const ibSafePage = Math.min(ibPage, ibTotalPages);
  const visibleIbProducts = useMemo(
    () => filteredIbProducts.slice((ibSafePage - 1) * IB_PAGE_SIZE, ibSafePage * IB_PAGE_SIZE),
    [filteredIbProducts, ibSafePage]
  );

  const draftSummary = useMemo(() => {
    let itemTypes = 0;
    let totalUnits = 0;
    let totalCostUsd = 0;
    let totalSellUsd = 0;

    if (docType === "INITIAL_BALANCE") {
      for (const p of products) {
        const row = ibRows[p.id];
        const qty = Number(row?.quantity || 0);
        if (qty <= 0) continue;
        itemTypes += 1;
        totalUnits += qty;
        totalCostUsd += qty * Number(row?.price_usd || 0);
        totalSellUsd += qty * Number(row?.selling_price_usd || 0);
      }
    } else {
      for (const row of docItems) {
        if (!row.product) continue;
        const qty = Number(row.quantity || 0);
        if (qty <= 0) continue;
        const p = productMap.get(Number(row.product));
        itemTypes += 1;
        totalUnits += qty;
        totalCostUsd += qty * Number(row.price_usd || 0);
        const sellPrice =
          row.selling_price_usd.trim() !== ""
            ? Number(row.selling_price_usd)
            : Number(p?.selling_price_usd || 0);
        totalSellUsd += qty * sellPrice;
      }
    }

    return {
      itemTypes,
      totalUnits,
      totalCostUsd,
      totalSellUsd,
      totalCostUzs: totalCostUsd * (shopRate || 0),
      totalSellUzs: totalSellUsd * (shopRate || 0),
    };
  }, [docType, products, ibRows, docItems, productMap, shopRate]);

  const handleBarcodeScan = async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    let found = products.find((p) => p.barcode === code);
    if (!found) {
      try {
        found = await productsApi.byBarcode(code);
      } catch {
        toast.error(`Shtrix-kod topilmadi: ${code}`);
        return;
      }
    }
    if (docType === "INITIAL_BALANCE") {
      const curQty = Number(ibRows[found.id]?.quantity || 0);
      updateIbRow(found.id, {
        quantity: String(curQty + 1),
        price_usd: ibRows[found.id]?.price_usd ?? found.cost_price_usd ?? "0.00",
        selling_price_usd: ibRows[found.id]?.selling_price_usd ?? found.selling_price_usd ?? "0.00",
      });
      setIbSearch(found.sku);
      setIbPage(1);
      toast.success(`"${found.name}" soni: ${curQty + 1}`);
      return;
    }
    const pid = String(found.id);
    setDocItems((prev) => {
      const existingIdx = prev.findIndex((r) => r.product === pid);
      if (existingIdx >= 0) {
        return prev.map((r, i) =>
          i === existingIdx ? { ...r, quantity: String(Number(r.quantity || 0) + 1) } : r
        );
      }
      const nextRow = {
        product: pid,
        quantity: "1",
        price_usd: found.cost_price_usd ?? "0.00",
        selling_price_usd: found.selling_price_usd ?? "",
        serialsText: "",
      };
      if (prev.length === 1 && !prev[0].product) return [nextRow];
      return [...prev, nextRow];
    });
    toast.success(`"${found.name}" qo'shildi`);
  };

  const handleIbXlsxFile = async (file: File | undefined) => {
    if (!file) return;
    setParsingXlsx(true);
    try {
      const matrix = await parseXlsx(file);
      const parsed = parseInitialBalanceRows(matrix, products);
      if (parsed.totalDataRows === 0 && parsed.errors.length === 0) {
        toast.error("XLSX faylda ma'lumot qatorlari topilmadi");
        return;
      }
      setImportPreview({ fileName: file.name, result: parsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "XLSX faylni o'qishda xatolik";
      toast.error(msg);
    } finally {
      setParsingXlsx(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const handleApplyIbImport = (
    items: AppliedInitialBalanceItem[],
    mode: InitialBalanceApplyMode,
    createdProductsCount: number
  ) => {
    setIbRows((prev) => {
      const next: Record<number, InitialBalanceRow> = {};
      if (mode === "replace") {
        for (const [idStr, row] of Object.entries(prev)) {
          next[Number(idStr)] = { ...row, quantity: "0", serialsText: "" };
        }
      } else {
        Object.assign(next, prev);
      }

      for (const item of items) {
        const cur = next[item.productId];
        if (mode === "merge" && cur && Number(cur.quantity || 0) > 0) {
          const mergedSerials = [cur.serialsText, item.serialsText].filter(Boolean).join(", ");
          next[item.productId] = {
            quantity: String(Number(cur.quantity || 0) + item.quantity),
            price_usd: item.priceUsd,
            selling_price_usd: item.sellingPriceUsd,
            serialsText: mergedSerials,
          };
        } else {
          next[item.productId] = {
            quantity: String(item.quantity),
            price_usd: item.priceUsd,
            selling_price_usd: item.sellingPriceUsd,
            serialsText: item.serialsText,
          };
        }
      }
      return next;
    });

    setImportPreview(null);
    setIbSearch("");
    setIbOnlyFilled(true);
    setIbPage(1);

    const totalUnits = items.reduce((sum, it) => sum + it.quantity, 0);
    const createdSuffix =
      createdProductsCount > 0 ? ` (${createdProductsCount} ta yangi tovar katalogga qo'shildi)` : "";
    toast.success(`${items.length} xil tovar (${totalUnits} dona) jadvalga yuklandi${createdSuffix}`);
  };

  const buildPayloadItems = () => {
    if (docType === "INITIAL_BALANCE") {
      return products
        .filter((p) => Number(ibRows[p.id]?.quantity || 0) > 0)
        .map((p) => {
          const r = ibRows[p.id];
          return {
            product: p.id,
            quantity: Number(r.quantity),
            price_usd: r.price_usd || "0.00",
            selling_price_usd: r.selling_price_usd.trim() ? r.selling_price_usd.trim() : null,
            serial_numbers: r.serialsText
              .split(/[\n,;]+/)
              .map((s) => s.trim())
              .filter(Boolean),
          };
        });
    }
    return docItems.map((it) => ({
      product: Number(it.product),
      quantity: Number(it.quantity),
      price_usd: it.price_usd || "0.00",
      selling_price_usd:
        docType === "RECEIPT" && it.selling_price_usd.trim() ? it.selling_price_usd.trim() : null,
      serial_numbers: it.serialsText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    }));
  };

  const createDocMutation = useMutation({
    mutationFn: async (postImmediately: boolean) => {
      const items = buildPayloadItems();
      if (items.length === 0) throw new Error("EMPTY_ITEMS");
      if (
        (docType === "INITIAL_BALANCE" || docType === "RECEIPT" || docType === "SURPLUS") &&
        !dstWh
      ) {
        throw new Error("NO_TARGET_WH");
      }
      const payload = {
        doc_number: docNumber,
        doc_type: docType,
        source_warehouse: srcWh ? Number(srcWh) : null,
        target_warehouse: dstWh ? Number(dstWh) : null,
        supplier: docType === "RECEIPT" && supplierId ? Number(supplierId) : null,
        exchange_rate: editingDoc?.exchange_rate ?? String(shopRate || 0),
        items,
      };
      if (editingDoc) {
        const updated = await warehouseApi.updateDocument(editingDoc.id, payload);
        return postImmediately && updated.status === "DRAFT"
          ? await warehouseApi.postDocument(updated.id)
          : updated;
      }
      const created = await warehouseApi.createDocument(payload);
      return postImmediately ? await warehouseApi.postDocument(created.id) : created;
    },
    onSuccess: (doc, postImmediately) => {
      onClose();
      toast.success(
        isEditingPosted
          ? `Hujjat ${doc.doc_number} yangilandi (qoldiq va qarz qayta hisoblandi)`
          : postImmediately
            ? `Hujjat ${doc.doc_number} saqlandi va tasdiqlandi`
            : isEditing
              ? `Qoralama ${doc.doc_number} yangilandi`
              : `Hujjat ${doc.doc_number} qoralama sifatida saqlandi`
      );
      queryClient.invalidateQueries({ queryKey: ["warehouse-docs"] });
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err: unknown) => {
      if (err instanceof Error && err.message === "EMPTY_ITEMS") {
        toast.error("Kamida bitta tovar uchun sonini (0 dan katta) kiriting");
        return;
      }
      if (err instanceof Error && err.message === "NO_TARGET_WH") {
        toast.error("Maqsad omborini tanlang");
        return;
      }
      const apiMsg =
        (err as { response?: { data?: { error?: { message?: string }; detail?: string } } })
          ?.response?.data?.error?.message ??
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      toast.error(apiMsg || "Hujjat yaratishda xatolik");
    },
  });

  return (
    <div className="rounded border border-slate-300 bg-white p-4">
      <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
        <h3 className="text-sm font-bold text-slate-900">
          {editingDoc
            ? `Hujjat ${editingDoc.doc_number} ni tahrirlash`
            : docType === "INITIAL_BALANCE"
              ? "Boshlang'ich qoldiq kiritish (barcha tovarlar)"
              : "Yangi ombor hujjati"}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Ro&apos;yxatga qaytish
        </button>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          createDocMutation.mutate(false);
        }}
        className="space-y-3"
      >
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div>
            <label className="mb-1 block font-medium">Hujjat № *</label>
            <input
              required
              value={docNumber}
              onChange={(e) => setDocNumber(e.target.value)}
              className="w-full rounded border border-slate-300 px-2 py-1.5"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">Turi *</label>
            <select
              value={docType}
              disabled={isEditing}
              onChange={(e) => setDocType(e.target.value as WarehouseDocType)}
              className="w-full rounded border border-slate-300 px-2 py-1.5 disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="INITIAL_BALANCE">Boshlang&apos;ich qoldiq</option>
              <option value="RECEIPT">Tovar kirim</option>
              <option value="TRANSFER">Ko&apos;chirish</option>
              <option value="INVENTORY">Inventarizatsiya</option>
              <option value="WRITE_OFF">Hisobdan chiqarish</option>
              <option value="SURPLUS">Ortiqcha kirim</option>
            </select>
          </div>
          {docType !== "INITIAL_BALANCE" && docType !== "RECEIPT" && docType !== "SURPLUS" && (
            <div>
              <label className="mb-1 block font-medium">Manba ombor</label>
              <select
                value={srcWh}
                onChange={(e) => setSrcWh(e.target.value)}
                className="w-full rounded border border-slate-300 px-2 py-1.5"
              >
                <option value="">—</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {docType !== "WRITE_OFF" && (
            <div>
              <label className="mb-1 block font-medium">
                {docType === "INITIAL_BALANCE" ? "Ombor *" : "Maqsad ombor"}
              </label>
              <select
                required={docType === "INITIAL_BALANCE" || docType === "RECEIPT"}
                value={dstWh}
                onChange={(e) => setDstWh(e.target.value)}
                className="w-full rounded border border-slate-300 px-2 py-1.5"
              >
                <option value="">—</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {docType === "RECEIPT" && (
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium">Ta&apos;minotchi *</label>
              <ReferenceSelect
                required
                value={supplierId}
                onChange={setSupplierId}
                placeholder="Ta'minotchi tanlang..."
                options={suppliers.map((s) => ({
                  value: s.id,
                  label: `${s.full_name} (${s.phone})`,
                }))}
                onCreateClick={() => setQuickSupplierOpen(true)}
                createTitle="Yangi ta'minotchi yaratish"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 rounded border border-blue-200 bg-blue-50/50 p-2.5 text-xs sm:grid-cols-4">
          <div>
            <p className="text-[11px] font-medium text-slate-600">Kiritilgan tovarlar</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {draftSummary.itemTypes} xil / {draftSummary.totalUnits} dona
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-600">Jami tannarx summasi</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {formatUsd(draftSummary.totalCostUsd)}
            </p>
            {shopRate > 0 && (
              <p className="font-mono text-[11px] text-slate-600">
                {formatUzs(draftSummary.totalCostUzs)}
              </p>
            )}
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-600">Jami sotuv summasi</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#1E40AF]">
              {formatUsd(draftSummary.totalSellUsd)}
            </p>
            {shopRate > 0 && (
              <p className="font-mono text-[11px] text-slate-600">
                {formatUzs(draftSummary.totalSellUzs)}
              </p>
            )}
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-600">Kutilayotgan yalpi foyda</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-emerald-700">
              {formatUsd(draftSummary.totalSellUsd - draftSummary.totalCostUsd)}
            </p>
            {shopRate > 0 && (
              <p className="font-mono text-[11px] text-slate-600">
                {formatUzs((draftSummary.totalSellUsd - draftSummary.totalCostUsd) * shopRate)}
              </p>
            )}
          </div>
        </div>

        {docType === "INITIAL_BALANCE" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs">
              <div className="flex min-w-[220px] flex-1 items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={ibSearch}
                    onChange={(e) => {
                      setIbSearch(e.target.value);
                      setIbPage(1);
                    }}
                    placeholder="Ro'yxatdan qidirish (nomi, artikul, shtrix-kod)..."
                    className="w-full rounded border border-slate-300 bg-white py-1.5 pl-8 pr-2.5"
                  />
                </div>
                <label className="inline-flex shrink-0 items-center gap-1.5 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={ibOnlyFilled}
                    onChange={(e) => {
                      setIbOnlyFilled(e.target.checked);
                      setIbPage(1);
                    }}
                  />
                  <span>Faqat kiritilganlar ({draftSummary.itemTypes})</span>
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={scanCode}
                  onChange={(e) => setScanCode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleBarcodeScan(scanCode);
                      setScanCode("");
                    }
                  }}
                  placeholder="Shtrix-kod skaner..."
                  className="w-40 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-medium hover:bg-slate-100"
                >
                  <Camera className="h-3.5 w-3.5" /> Kamera
                </button>
                <button
                  type="button"
                  onClick={() => downloadInitialBalanceTemplate(products)}
                  title="Boshlang'ich qoldiq uchun Excel shablonini yuklab olish"
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" /> Shablon XLSX
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".xlsx"
                  tabIndex={-1}
                  aria-label="Boshlang'ich qoldiq XLSX faylini tanlash"
                  className="hidden"
                  onChange={(e) => handleIbXlsxFile(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={parsingXlsx || productsLoading}
                  onClick={() => importInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-emerald-600 bg-emerald-50 px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                >
                  {parsingXlsx ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {parsingXlsx ? "O'qilmoqda..." : "Excel import"}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickProductRowIdx("IB")}
                  className="inline-flex items-center gap-1 rounded border border-blue-600 bg-white px-2.5 py-1.5 font-semibold text-[#1E40AF] hover:bg-blue-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Yangi tovar
                </button>
              </div>
            </div>

            {!isDesktop ? (
              /* Mobile Card Entry List for Initial Balance */
              <div className="space-y-2.5">
              {productsLoading ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                  Tovarlar ro&apos;yxati yuklanmoqda...
                </div>
              ) : visibleIbProducts.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                  Tovarlar topilmadi
                </div>
              ) : (
                visibleIbProducts.map((p) => {
                  const row = ibRows[p.id] ?? {
                    quantity: "0",
                    price_usd: p.cost_price_usd ?? "0.00",
                    selling_price_usd: p.selling_price_usd ?? "0.00",
                    serialsText: "",
                  };
                  const qty = Number(row.quantity || 0);
                  const costLine = qty * Number(row.price_usd || 0);
                  const sellLine = qty * Number(row.selling_price_usd || 0);
                  const existingQty = targetStockByProduct.get(p.id) ?? 0;
                  return (
                    <div
                      key={p.id}
                      className={`rounded-2xl border p-3 text-xs ${
                        qty > 0 ? "border-[#1E40AF]/50 bg-blue-50/40" : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold text-slate-900">{p.name}</p>
                          <p className="truncate font-mono text-[10px] text-slate-500">
                            {p.sku} · Qoldiq: {existingQty}
                          </p>
                        </div>
                        {qty > 0 && (
                          <div className="shrink-0 text-right font-mono">
                            <p className="font-bold text-slate-900">{formatUsd(costLine)}</p>
                            <p className="text-[10px] font-semibold text-[#1E40AF]">
                              Sotuv: {formatUsd(sellLine)}
                            </p>
                          </div>
                        )}
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 gap-2">
                        <div>
                          <label className="mb-0.5 block text-[10px] font-medium text-slate-500">Soni</label>
                          <NumericInput
                            allowDecimal={false}
                            value={row.quantity}
                            onValueChange={(val) => updateIbRow(p.id, { quantity: val })}
                            aria-label={`${p.name} soni`}
                            className="compact-control h-9 w-full rounded-xl border border-slate-300 bg-white px-2 text-right font-mono text-xs font-bold"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-medium text-slate-500">Narxi ($)</label>
                          <NumericInput
                            value={row.price_usd}
                            onValueChange={(val) => updateIbRow(p.id, { price_usd: val })}
                            aria-label={`${p.name} kelish narxi`}
                            className="compact-control h-9 w-full rounded-xl border border-slate-300 bg-white px-2 text-right font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[10px] font-medium text-slate-500">Sotilish ($)</label>
                          <NumericInput
                            value={row.selling_price_usd}
                            onValueChange={(val) => updateIbRow(p.id, { selling_price_usd: val })}
                            aria-label={`${p.name} sotish narxi`}
                            className="compact-control h-9 w-full rounded-xl border border-slate-300 bg-white px-2 text-right font-mono text-xs"
                          />
                        </div>
                      </div>
                      {p.has_serial_number && qty > 0 && (
                        <input
                          type="text"
                          value={row.serialsText}
                          onChange={(e) => updateIbRow(p.id, { serialsText: e.target.value })}
                          placeholder={`${qty} ta S/N vergul bilan kiriting...`}
                          className="mt-2 w-full rounded-xl border border-amber-400 bg-white px-2.5 py-1.5 font-mono text-xs"
                        />
                      )}
                    </div>
                  );
                })
              )}
              </div>
            ) : (
              /* Desktop Table */
              <div className="max-h-[460px] overflow-auto rounded border border-slate-300">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                  <tr>
                    <th className="border-b border-r border-slate-200 px-2 py-2 text-center">#</th>
                    <th className="border-b border-r border-slate-200 px-2.5 py-2">Tovar nomi / SKU</th>
                    <th className="border-b border-r border-slate-200 px-2 py-2 text-right">Omborda bor</th>
                    <th className="w-24 border-b border-r border-slate-200 px-2 py-2 text-right">Soni</th>
                    <th className="w-28 border-b border-r border-slate-200 px-2 py-2 text-right">Narxi ($)</th>
                    <th className="w-28 border-b border-r border-slate-200 px-2 py-2 text-right">Sotilish ($)</th>
                    <th className="border-b border-r border-slate-200 px-2.5 py-2 text-right">Summasi ($)</th>
                    <th className="border-b border-slate-200 px-2.5 py-2 text-right">Sotuv summasi ($)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {productsLoading ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-500">
                        Tovarlar ro&apos;yxati yuklanmoqda...
                      </td>
                    </tr>
                  ) : visibleIbProducts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-slate-500">
                        Tovarlar topilmadi
                      </td>
                    </tr>
                  ) : (
                    visibleIbProducts.map((p, idx) => {
                      const row = ibRows[p.id] ?? {
                        quantity: "0",
                        price_usd: p.cost_price_usd ?? "0.00",
                        selling_price_usd: p.selling_price_usd ?? "0.00",
                        serialsText: "",
                      };
                      const qty = Number(row.quantity || 0);
                      const costLine = qty * Number(row.price_usd || 0);
                      const sellLine = qty * Number(row.selling_price_usd || 0);
                      const existingQty = targetStockByProduct.get(p.id) ?? 0;
                      return (
                        <tr
                          key={p.id}
                          className={qty > 0 ? "bg-blue-50/40" : "bg-white hover:bg-slate-50"}
                        >
                          <td className="border-r border-slate-200 px-2 py-1.5 text-center font-mono text-slate-500">
                            {(ibSafePage - 1) * IB_PAGE_SIZE + idx + 1}
                          </td>
                          <td className="border-r border-slate-200 px-2.5 py-1.5">
                            <div className="font-semibold text-slate-900">{p.name}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {p.sku}
                              {p.barcode && p.barcode !== p.sku ? ` · ${p.barcode}` : ""}
                              {p.category_name ? ` · ${p.category_name}` : ""}
                            </div>
                            {p.has_serial_number && qty > 0 && (
                              <input
                                type="text"
                                value={row.serialsText}
                                onChange={(e) => updateIbRow(p.id, { serialsText: e.target.value })}
                                placeholder={`${qty} ta S/N vergul bilan kiriting...`}
                                className="mt-1 w-full rounded border border-amber-400 bg-white px-2 py-1 font-mono text-[11px]"
                              />
                            )}
                          </td>
                          <td className="border-r border-slate-200 px-2 py-1.5 text-right font-mono text-slate-600">
                            {existingQty}
                          </td>
                          <td className="border-r border-slate-200 px-1.5 py-1">
                            <NumericInput
                              allowDecimal={false}
                              value={row.quantity}
                              onValueChange={(val) => updateIbRow(p.id, { quantity: val })}
                              aria-label={`${p.name} soni`}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono font-semibold"
                            />
                          </td>
                          <td className="border-r border-slate-200 px-1.5 py-1">
                            <NumericInput
                              value={row.price_usd}
                              onValueChange={(val) => updateIbRow(p.id, { price_usd: val })}
                              aria-label={`${p.name} kelish narxi`}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono"
                            />
                          </td>
                          <td className="border-r border-slate-200 px-1.5 py-1">
                            <NumericInput
                              value={row.selling_price_usd}
                              onValueChange={(val) => updateIbRow(p.id, { selling_price_usd: val })}
                              aria-label={`${p.name} sotish narxi`}
                              className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono"
                            />
                          </td>
                          <td className="border-r border-slate-200 px-2.5 py-1.5 text-right font-mono font-semibold text-slate-900">
                            <div>{formatUsd(costLine)}</div>
                            {qty > 0 && shopRate > 0 && (
                              <div className="text-[10px] font-normal text-slate-500">
                                {formatUzs(costLine * shopRate)}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-mono font-semibold text-[#1E40AF]">
                            <div>{formatUsd(sellLine)}</div>
                            {qty > 0 && shopRate > 0 && (
                              <div className="text-[10px] font-normal text-slate-500">
                                {formatUzs(sellLine * shopRate)}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              </div>
            )}

            {ibTotalPages > 1 && (
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>
                  Sahifa {ibSafePage} / {ibTotalPages} (jami {filteredIbProducts.length} ta tovar)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={ibSafePage <= 1}
                    onClick={() => setIbPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Oldingi
                  </button>
                  <button
                    type="button"
                    disabled={ibSafePage >= ibTotalPages}
                    onClick={() => setIbPage((p) => Math.min(ibTotalPages, p + 1))}
                    className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Keyingi
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs">
              <input
                type="text"
                value={scanCode}
                onChange={(e) => setScanCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleBarcodeScan(scanCode);
                    setScanCode("");
                  }
                }}
                placeholder="Shtrix-kod skanerlang (Enter)..."
                className="min-w-[200px] flex-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-medium hover:bg-slate-100"
              >
                <Camera className="h-3.5 w-3.5" /> Kamera skaner
              </button>
            </div>

            <div className="max-h-96 space-y-2 overflow-y-auto border-y border-slate-200 py-2">
              {docItems.map((item, idx) => {
                const lineSumUsd = Number(item.quantity || 0) * Number(item.price_usd || 0);
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-12 items-center gap-2 rounded bg-slate-50 p-2 text-xs"
                  >
                    <div
                      className={
                        docType === "RECEIPT"
                          ? "col-span-12 sm:col-span-4"
                          : "col-span-12 sm:col-span-6"
                      }
                    >
                      <ReferenceSelect
                        searchable
                        required
                        value={item.product}
                        onChange={(val) => {
                          const selected = products.find((p) => String(p.id) === val);
                          setDocItems((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? {
                                    ...row,
                                    product: val,
                                    price_usd: selected?.cost_price_usd ?? row.price_usd,
                                    selling_price_usd:
                                      selected?.selling_price_usd ?? row.selling_price_usd,
                                  }
                                : row
                            )
                          );
                        }}
                        placeholder="Tovar nomi, SKU yoki shtrix-kod..."
                        options={products.map((p) => ({
                          value: p.id,
                          label: `${p.name} — ${p.sku}${p.barcode && p.barcode !== p.sku ? ` (${p.barcode})` : ""}`,
                        }))}
                        onCreateClick={() => setQuickProductRowIdx(idx)}
                        createTitle="Yangi tovar yaratish"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <NumericInput
                        allowDecimal={false}
                        required
                        placeholder="Soni"
                        value={item.quantity}
                        onValueChange={(val) =>
                          setDocItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, quantity: val } : row))
                          )
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono"
                      />
                    </div>
                    <div className="col-span-4 sm:col-span-2">
                      <NumericInput
                        placeholder={docType === "RECEIPT" ? "Tannarx ($)" : "$ Narxi"}
                        value={item.price_usd}
                        onValueChange={(val) =>
                          setDocItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, price_usd: val } : row))
                          )
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono"
                      />
                    </div>
                    {docType === "RECEIPT" && (
                      <div className="col-span-4 sm:col-span-2">
                        <NumericInput
                          placeholder="Sotuv ($)"
                          value={item.selling_price_usd}
                          onValueChange={(val) =>
                            setDocItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, selling_price_usd: val } : row
                              )
                            )
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono"
                        />
                      </div>
                    )}
                    <div className="col-span-3 text-right font-mono font-semibold text-slate-800 sm:col-span-1">
                      {formatUsd(lineSumUsd)}
                    </div>
                    <div className="col-span-1 flex justify-end">
                      {docItems.length > 1 && (
                        <button
                          type="button"
                          aria-label="Qatorni o'chirish"
                          onClick={() => setDocItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded p-1.5 text-red-600 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div>
            {docType !== "INITIAL_BALANCE" && (
              <button
                type="button"
                onClick={() =>
                  setDocItems((prev) => [
                    ...prev,
                    {
                      product: "",
                      quantity: "1",
                      price_usd: "0.00",
                      selling_price_usd: "",
                      serialsText: "",
                    },
                  ])
                }
                className="flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" /> Qator qo&apos;shish
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-slate-300 px-3 py-1.5 text-xs"
            >
              Bekor
            </button>
            {isEditingPosted ? (
              <button
                type="submit"
                disabled={createDocMutation.isPending}
                className="rounded bg-[#1E40AF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
              >
                O&apos;zgarishlarni saqlash
              </button>
            ) : (
              <>
                <button
                  type="submit"
                  disabled={createDocMutation.isPending}
                  className="rounded border border-[#1E40AF] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1E40AF] hover:bg-blue-50 disabled:opacity-60"
                >
                  Qoralama saqlash
                </button>
                <button
                  type="button"
                  disabled={createDocMutation.isPending}
                  onClick={() => createDocMutation.mutate(true)}
                  className="rounded bg-[#1E40AF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  Saqlash va tasdiqlash
                </button>
              </>
            )}
          </div>
        </div>
      </form>

      {quickSupplierOpen && (
        <QuickCounterpartyModal
          kind="supplier"
          onClose={() => setQuickSupplierOpen(false)}
          onCreated={(s) => setSupplierId(String(s.id))}
        />
      )}

      {quickProductRowIdx !== null && (
        <QuickProductModal
          onClose={() => setQuickProductRowIdx(null)}
          onCreated={(p) => {
            if (quickProductRowIdx === "IB") {
              updateIbRow(p.id, {
                quantity: "1",
                price_usd: p.cost_price_usd ?? "0.00",
                selling_price_usd: p.selling_price_usd ?? "0.00",
              });
              setIbSearch(p.sku);
              setIbPage(1);
            } else {
              setDocItems((prev) =>
                prev.map((row, i) =>
                  i === quickProductRowIdx
                    ? {
                        ...row,
                        product: String(p.id),
                        price_usd: p.cost_price_usd ?? row.price_usd,
                        selling_price_usd: p.selling_price_usd ?? row.selling_price_usd,
                      }
                    : row
                )
              );
            }
          }}
        />
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={(code) => {
            setScannerOpen(false);
            handleBarcodeScan(code);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {importPreview && (
        <InitialBalanceImportModal
          fileName={importPreview.fileName}
          result={importPreview.result}
          existingFilledCount={draftSummary.itemTypes}
          shopRate={shopRate}
          onClose={() => setImportPreview(null)}
          onApply={handleApplyIbImport}
        />
      )}
    </div>
  );
};
