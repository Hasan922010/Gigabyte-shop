import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowLeftRight,
  Camera,
  ClipboardCheck,
  Eye,
  FileMinus2,
  FilePlus2,
  PackageCheck,
  PackagePlus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { productsApi, salesApi, warehouseApi } from "../../api/endpoints";
import { BarcodeScannerModal } from "../../components/BarcodeScannerModal";
import { DataGrid } from "../../components/DataGrid";
import { QuickCounterpartyModal, QuickProductModal } from "../../components/QuickCreateModals";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Modal } from "../../components/ui/Modal";
import { NumericInput } from "../../components/ui/NumericInput";
import { ReferenceSelect } from "../../components/ui/ReferenceSelect";
import { useAppStore } from "../../store/useAppStore";
import { toast } from "../../store/useToastStore";
import type { StockBalance, Warehouse, WarehouseDocType, WarehouseDocument } from "../../types";
import { formatUsd, formatUzs } from "../../utils/format";
import { DOC_STATUS_LABELS, DOC_TYPE_LABELS, translateLabel } from "../../utils/labels";

interface DraftDocItem {
  product: string;
  quantity: string;
  price_usd: string;
  selling_price_usd: string;
  serialsText: string;
}

const DOC_TYPE_CARDS: Array<{
  type: WarehouseDocType;
  label: string;
  description: string;
  accentClass: string;
  icon: React.ReactNode;
}> = [
  {
    type: "INITIAL_BALANCE",
    label: "Boshlang'ich qoldiq",
    description: "Ombordagi dastlabki qoldiqlarni kiritish",
    accentClass: "border-t-[#1E40AF] text-[#1E40AF]",
    icon: <PackageCheck className="h-5 w-5" />,
  },
  {
    type: "RECEIPT",
    label: "Tovar kirim",
    description: "Ta'minotchidan yangi tovarlar kirimi",
    accentClass: "border-t-emerald-600 text-emerald-700",
    icon: <PackagePlus className="h-5 w-5" />,
  },
  {
    type: "TRANSFER",
    label: "Ko'chirish",
    description: "Omborlar o'rtasida tovar ko'chirish",
    accentClass: "border-t-[#1E40AF] text-[#1E40AF]",
    icon: <ArrowLeftRight className="h-5 w-5" />,
  },
  {
    type: "INVENTORY",
    label: "Inventarizatsiya",
    description: "Ombor qoldiqlarini sanash va solishtirish",
    accentClass: "border-t-indigo-600 text-indigo-700",
    icon: <ClipboardCheck className="h-5 w-5" />,
  },
  {
    type: "WRITE_OFF",
    label: "Hisobdan chiqarish",
    description: "Yaroqsiz yoki kamomad tovarlarni chiqarish",
    accentClass: "border-t-red-600 text-red-700",
    icon: <FileMinus2 className="h-5 w-5" />,
  },
  {
    type: "SURPLUS",
    label: "Ortiqcha kirim",
    description: "Inventarizatsiyadan chiqqan ortiqcha tovarlar",
    accentClass: "border-t-teal-600 text-teal-700",
    icon: <FilePlus2 className="h-5 w-5" />,
  },
];

export const WarehousePage: React.FC = () => {
  const user = useAppStore((s) => s.user);
  const activeWarehouseId = useAppStore((s) => s.activeWarehouseId);
  const shopRate = useAppStore((s) => s.shopRate);
  const queryClient = useQueryClient();

  const isAdmin = Boolean(user?.is_superuser || user?.role === "ADMIN");
  const canManageDocs = Boolean(isAdmin || user?.role === "WAREHOUSE");

  const [view, setView] = useState<"stock" | "docs" | "warehouses">("stock");
  const [search, setSearch] = useState("");

  // Warehouse modal
  const [whModal, setWhModal] = useState(false);
  const [editingWh, setEditingWh] = useState<Warehouse | null>(null);
  const [whName, setWhName] = useState("");
  const [whDefault, setWhDefault] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // Document inline views (no modal)
  const [selectedDocType, setSelectedDocType] = useState<WarehouseDocType | null>(null);
  const [docCreating, setDocCreating] = useState(false);
  const [detailDoc, setDetailDoc] = useState<WarehouseDocument | null>(null);
  const [scanCode, setScanCode] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [docNumber, setDocNumber] = useState("");
  const [docType, setDocType] = useState<WarehouseDocType>("RECEIPT");
  const [srcWh, setSrcWh] = useState<string>("");
  const [dstWh, setDstWh] = useState<string>("");
  const [supplierId, setSupplierId] = useState<string>("");
  const [quickSupplierOpen, setQuickSupplierOpen] = useState(false);
  const [quickProductRowIdx, setQuickProductRowIdx] = useState<number | null>(null);
  const [docItems, setDocItems] = useState<DraftDocItem[]>([
    { product: "", quantity: "1", price_usd: "0.00", selling_price_usd: "", serialsText: "" },
  ]);

  const { data: stock = [], isLoading: stockLoading } = useQuery({
    queryKey: ["stock", activeWarehouseId, search],
    queryFn: () => warehouseApi.stock(activeWarehouseId ?? undefined, search),
  });

  const { data: documents = [], isLoading: docsLoading } = useQuery({
    queryKey: ["warehouse-docs"],
    queryFn: warehouseApi.documents,
    enabled: view === "docs",
  });

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses"],
    queryFn: warehouseApi.warehouses,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products", ""],
    queryFn: () => productsApi.list(""),
    enabled: docCreating || view === "stock",
  });

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const stockValuation = useMemo(() => {
    let totalUnits = 0;
    let totalCostUsd = 0;
    let totalSellUsd = 0;
    for (const s of stock) {
      const p = productMap.get(s.product);
      totalUnits += s.quantity;
      totalCostUsd += s.quantity * Number(p?.cost_price_usd || 0);
      totalSellUsd += s.quantity * Number(p?.selling_price_usd || 0);
    }
    return {
      totalUnits,
      totalCostUsd,
      totalSellUsd,
      totalCostUzs: totalCostUsd * (shopRate || 0),
      totalSellUzs: totalSellUsd * (shopRate || 0),
    };
  }, [stock, productMap, shopRate]);

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers", ""],
    queryFn: () => salesApi.suppliers(""),
    enabled: docCreating,
  });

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

  const postMutation = useMutation({
    mutationFn: (id: number) => warehouseApi.postDocument(id),
    onSuccess: (doc) => {
      toast.success(`Hujjat ${doc.doc_number} tasdiqlandi`);
      queryClient.invalidateQueries({ queryKey: ["warehouse-docs"] });
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error
          ?.message ?? "Tasdiqlashda xatolik";
      toast.error(msg);
    },
  });

  const deleteDocMutation = useMutation({
    mutationFn: (id: number) => warehouseApi.deleteDocument(id),
    onSuccess: () => {
      toast.success("Hujjat o'chirildi");
      queryClient.invalidateQueries({ queryKey: ["warehouse-docs"] });
    },
    onError: () => toast.error("Hujjatni o'chirishda xatolik"),
  });

  const createDocMutation = useMutation({
    mutationFn: () =>
      warehouseApi.createDocument({
        doc_number: docNumber,
        doc_type: docType,
        source_warehouse: srcWh ? Number(srcWh) : null,
        target_warehouse: dstWh ? Number(dstWh) : null,
        supplier: docType === "RECEIPT" && supplierId ? Number(supplierId) : null,
        exchange_rate: String(shopRate || 0),
        items: docItems.map((it) => ({
          product: Number(it.product),
          quantity: Number(it.quantity),
          price_usd: it.price_usd || "0.00",
          selling_price_usd:
            docType === "RECEIPT" && it.selling_price_usd.trim() ? it.selling_price_usd.trim() : null,
          serial_numbers: it.serialsText
            .split(/[\n,;]+/)
            .map((s) => s.trim())
            .filter(Boolean),
        })),
      }),
    onSuccess: (doc) => {
      setDocCreating(false);
      toast.success(`Hujjat ${doc.doc_number} yaratildi`);
      queryClient.invalidateQueries({ queryKey: ["warehouse-docs"] });
    },
    onError: () => toast.error("Hujjat yaratishda xatolik"),
  });

  const saveWhMutation = useMutation({
    mutationFn: () =>
      editingWh
        ? warehouseApi.updateWarehouse(editingWh.id, { name: whName, is_default: whDefault })
        : warehouseApi.createWarehouse({ name: whName, is_default: whDefault }),
    onSuccess: () => {
      setWhModal(false);
      toast.success("Ombor saqlandi");
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    },
    onError: () => toast.error("Omborni saqlashda xatolik"),
  });

  const deleteWhMutation = useMutation({
    mutationFn: (id: number) => warehouseApi.deleteWarehouse(id),
    onSuccess: () => {
      toast.success("Ombor o'chirildi");
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    },
    onError: () => toast.error("Omborni o'chirishda xatolik (bog'langan yozuvlar bo'lishi mumkin)"),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setView("stock")}
            className={`rounded px-3 py-1.5 text-xs font-semibold ${
              view === "stock" ? "bg-[#1E40AF] text-white" : "border border-slate-300 bg-white text-slate-700"
            }`}
          >
            Joriy qoldiqlar
          </button>
          <button
            onClick={() => {
              setView("docs");
              setSelectedDocType(null);
              setDocCreating(false);
              setDetailDoc(null);
            }}
            className={`rounded px-3 py-1.5 text-xs font-semibold ${
              view === "docs" ? "bg-[#1E40AF] text-white" : "border border-slate-300 bg-white text-slate-700"
            }`}
          >
            Ombor hujjatlari
          </button>
          {isAdmin && (
            <button
              onClick={() => setView("warehouses")}
              className={`rounded px-3 py-1.5 text-xs font-semibold ${
                view === "warehouses" ? "bg-[#1E40AF] text-white" : "border border-slate-300 bg-white text-slate-700"
              }`}
            >
              Omborlar
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {view === "stock" && (
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Qoldiqdan qidirish..."
              className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs sm:w-64"
            />
          )}
          {view === "docs" && canManageDocs && !docCreating && !detailDoc && (
            <button
              onClick={() => {
                setDocNumber(`DOC-${Date.now().toString().slice(-6)}`);
                setDocType(selectedDocType ?? "RECEIPT");
                setSrcWh("");
                setDstWh(activeWarehouseId ? String(activeWarehouseId) : warehouses[0] ? String(warehouses[0].id) : "");
                setDocItems([
                  { product: "", quantity: "1", price_usd: "0.00", selling_price_usd: "", serialsText: "" },
                ]);
                setDocCreating(true);
              }}
              className="flex items-center gap-1 rounded bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" /> Yangi hujjat
            </button>
          )}
          {view === "warehouses" && isAdmin && (
            <button
              onClick={() => {
                setEditingWh(null);
                setWhName("");
                setWhDefault(false);
                setWhModal(true);
              }}
              className="flex items-center gap-1 rounded bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" /> Yangi ombor
            </button>
          )}
        </div>
      </div>

      {view === "stock" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded border border-slate-300 bg-white p-3">
              <p className="text-[11px] font-medium uppercase text-slate-600">Jami qoldiq</p>
              <p className="mt-1 font-mono text-base font-bold text-slate-900">
                {stockValuation.totalUnits} dona
              </p>
            </div>
            <div className="rounded border border-slate-300 bg-white p-3">
              <p className="text-[11px] font-medium uppercase text-slate-600">
                Tannarx bo&apos;yicha summa
              </p>
              <p className="mt-1 font-mono text-base font-bold text-slate-900">
                {formatUsd(stockValuation.totalCostUsd)}
              </p>
              {shopRate > 0 && (
                <p className="font-mono text-[11px] text-slate-600">
                  {formatUzs(stockValuation.totalCostUzs)}
                </p>
              )}
            </div>
            <div className="rounded border border-slate-300 bg-white p-3">
              <p className="text-[11px] font-medium uppercase text-slate-600">
                Sotuv narxi bo&apos;yicha summa
              </p>
              <p className="mt-1 font-mono text-base font-bold text-[#1E40AF]">
                {formatUsd(stockValuation.totalSellUsd)}
              </p>
              {shopRate > 0 && (
                <p className="font-mono text-[11px] text-slate-600">
                  {formatUzs(stockValuation.totalSellUzs)}
                </p>
              )}
            </div>
          </div>

          <DataGrid<StockBalance>
            rows={stock}
            isLoading={stockLoading}
            getRowKey={(s) => s.id}
            columns={[
              { key: "wh", header: "Ombor", render: (s) => s.warehouse_name },
              { key: "sku", header: "Artikul", render: (s) => s.product_sku },
              { key: "name", header: "Tovar", render: (s) => s.product_name },
              { key: "qty", header: "Qoldiq", align: "right", render: (s) => s.quantity },
              {
                key: "cost",
                header: "Tannarx ($)",
                align: "right",
                render: (s) => formatUsd(productMap.get(s.product)?.cost_price_usd ?? 0),
              },
              {
                key: "total_cost",
                header: "Jami tannarx ($)",
                align: "right",
                render: (s) =>
                  formatUsd(s.quantity * Number(productMap.get(s.product)?.cost_price_usd || 0)),
              },
              {
                key: "sell",
                header: "Sotuv ($)",
                align: "right",
                render: (s) => formatUsd(productMap.get(s.product)?.selling_price_usd ?? 0),
              },
              {
                key: "total_sell",
                header: "Jami sotuv ($)",
                align: "right",
                render: (s) =>
                  formatUsd(s.quantity * Number(productMap.get(s.product)?.selling_price_usd || 0)),
              },
            ]}
          />
        </div>
      )}

      {view === "docs" && !selectedDocType && !docCreating && !detailDoc && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DOC_TYPE_CARDS.map((card) => {
            const count = documents.filter((d) => d.doc_type === card.type).length;
            return (
              <button
                key={card.type}
                type="button"
                onClick={() => setSelectedDocType(card.type)}
                className={`group flex flex-col items-start rounded-md border border-slate-300 border-t-2 ${card.accentClass} bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="rounded bg-slate-100 p-2 transition-colors group-hover:bg-blue-50">
                    {card.icon}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {count} ta
                  </span>
                </div>
                <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
                  {card.label}
                </h3>
                <p className="mt-1 text-xs text-slate-600">{card.description}</p>
              </button>
            );
          })}
        </div>
      )}

      {view === "docs" && selectedDocType && !docCreating && !detailDoc && (
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded border border-slate-300 bg-white px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedDocType(null)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Hujjat turlari
              </button>
              <h3 className="text-sm font-bold text-slate-900">
                {DOC_TYPE_CARDS.find((c) => c.type === selectedDocType)?.label}
              </h3>
            </div>
            <span className="font-mono text-xs text-slate-600">
              {documents.filter((d) => d.doc_type === selectedDocType).length} ta hujjat
            </span>
          </div>
          <DataGrid<WarehouseDocument>
            rows={documents.filter((d) => d.doc_type === selectedDocType)}
            isLoading={docsLoading}
            getRowKey={(d) => d.id}
            onRowActivate={(d) => setDetailDoc(d)}
            columns={[
              { key: "num", header: "Hujjat №", render: (d) => d.doc_number },
              { key: "type", header: "Turi", render: (d) => translateLabel(DOC_TYPE_LABELS, d.doc_type) },
              { key: "supplier", header: "Ta'minotchi", render: (d) => d.supplier_name ?? "—" },
              { key: "status", header: "Holati", render: (d) => translateLabel(DOC_STATUS_LABELS, d.status) },
              { key: "total", header: "Summa ($)", align: "right", render: (d) => formatUsd(d.total_amount_usd) },
              { key: "user", header: "Muallif", render: (d) => d.created_by_username },
              {
                key: "action",
                header: "Amal",
                align: "center",
                render: (d) => (
                  <div className="flex items-center justify-center gap-1.5">
                    <button
                      onClick={() => setDetailDoc(d)}
                      aria-label="Hujjatni ko'rish"
                      className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    {d.status === "DRAFT" && (
                      <>
                        <button
                          onClick={() => postMutation.mutate(d.id)}
                          disabled={postMutation.isPending}
                          className="rounded bg-[#1E40AF] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-blue-800"
                        >
                          Tasdiqlash
                        </button>
                        <button
                          aria-label="Hujjatni o'chirish"
                          onClick={() =>
                            setConfirmState({
                              message: `Hujjat ${d.doc_number} o'chirilsinmi?`,
                              onConfirm: () => deleteDocMutation.mutate(d.id),
                            })
                          }
                          className="rounded p-1 text-slate-600 hover:bg-red-100 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {view === "warehouses" && (
        <DataGrid<Warehouse>
          rows={warehouses}
          getRowKey={(w) => w.id}
          columns={[
            { key: "id", header: "ID", render: (w) => w.id },
            { key: "name", header: "Ombor nomi", render: (w) => w.name },
            {
              key: "def",
              header: "Asosiy",
              align: "center",
              render: (w) => (w.is_default ? "Ha" : "—"),
            },
            {
              key: "actions",
              header: "Amallar",
              align: "center",
              render: (w) => (
                <div className="flex items-center justify-center gap-1.5">
                  <button
                    aria-label="Omborni tahrirlash"
                    onClick={() => {
                      setEditingWh(w);
                      setWhName(w.name);
                      setWhDefault(w.is_default);
                      setWhModal(true);
                    }}
                    className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    aria-label="Omborni o'chirish"
                    onClick={() =>
                      setConfirmState({
                        message: `'${w.name}' o'chirilsinmi?`,
                        onConfirm: () => deleteWhMutation.mutate(w.id),
                      })
                    }
                    className="rounded p-1 text-slate-600 hover:bg-red-100 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {whModal && (
        <Modal
          title={editingWh ? "Omborni tahrirlash" : "Yangi ombor"}
          onClose={() => setWhModal(false)}
          maxWidthClass="max-w-sm"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveWhMutation.mutate();
            }}
            className="space-y-3"
          >
            <input
              required
              autoFocus
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              placeholder="Ombor nomi"
              className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
            />
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={whDefault}
                onChange={(e) => setWhDefault(e.target.checked)}
              />
              Asosiy ombor
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWhModal(false)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs"
              >
                Bekor
              </button>
              <button type="submit" className="rounded bg-white px-3 py-1.5 text-xs font-semibold">
                Saqlash
              </button>
            </div>
          </form>
        </Modal>
      )}

      {view === "docs" && docCreating && (
        <div className="rounded border border-slate-300 bg-white p-4">
          <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
            <h3 className="text-sm font-bold text-slate-900">Yangi ombor hujjati</h3>
            <button
              type="button"
              onClick={() => setDocCreating(false)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Ro&apos;yxatga qaytish
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createDocMutation.mutate();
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
                  onChange={(e) => setDocType(e.target.value as WarehouseDocType)}
                  className="w-full rounded border border-slate-300 px-2 py-1.5"
                >
                  <option value="INITIAL_BALANCE">Boshlang&apos;ich qoldiq</option>
                  <option value="RECEIPT">Tovar kirim</option>
                  <option value="TRANSFER">Ko&apos;chirish</option>
                  <option value="INVENTORY">Inventarizatsiya</option>
                  <option value="WRITE_OFF">Hisobdan chiqarish</option>
                  <option value="SURPLUS">Ortiqcha kirim</option>
                </select>
              </div>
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
              <div>
                <label className="mb-1 block font-medium">Maqsad ombor</label>
                <select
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
              {docItems.map((item, idx) => (
                <div key={idx} className="grid grid-cols-12 items-start gap-2 rounded bg-slate-50 p-2 text-xs">
                  <div className={docType === "RECEIPT" ? "col-span-12 sm:col-span-5" : "col-span-12 sm:col-span-7"}>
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
                                  selling_price_usd: selected?.selling_price_usd ?? row.selling_price_usd,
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
                  <div className={docType === "RECEIPT" ? "col-span-4 sm:col-span-2" : "col-span-5 sm:col-span-2"}>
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
                  <div className={docType === "RECEIPT" ? "col-span-4 sm:col-span-2" : "col-span-5 sm:col-span-2"}>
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
                            prev.map((row, i) => (i === idx ? { ...row, selling_price_usd: val } : row))
                          )
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1.5 font-mono"
                      />
                    </div>
                  )}
                  <div className="col-span-2 flex justify-end sm:col-span-1">
                    {docItems.length > 1 && (
                      <button
                        type="button"
                        aria-label="Qatorni o'chirish"
                        onClick={() => setDocItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-red-600 hover:bg-red-100 rounded"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setDocItems((prev) => [
                    ...prev,
                    { product: "", quantity: "1", price_usd: "0.00", selling_price_usd: "", serialsText: "" },
                  ])
                }
                className="flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" /> Qator qo&apos;shish
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDocCreating(false)}
                  className="rounded border border-slate-300 px-3 py-1.5 text-xs"
                >
                  Bekor
                </button>
                <button
                  type="submit"
                  disabled={createDocMutation.isPending}
                  className="rounded bg-[#1E40AF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Qoralama saqlash
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {view === "docs" && detailDoc && (
        <div className="rounded border border-slate-300 bg-white p-4">
          <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
            <h3 className="text-sm font-bold text-slate-900">
              Hujjat {detailDoc.doc_number} ({translateLabel(DOC_TYPE_LABELS, detailDoc.doc_type)})
            </h3>
            <button
              type="button"
              onClick={() => setDetailDoc(null)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Ro&apos;yxatga qaytish
            </button>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex flex-wrap justify-between gap-2 text-slate-600">
              <span>Holati: <strong>{translateLabel(DOC_STATUS_LABELS, detailDoc.status)}</strong></span>
              {detailDoc.supplier_name && (
                <span>Ta&apos;minotchi: <strong>{detailDoc.supplier_name}</strong></span>
              )}
              <span>Jami: <strong className="font-mono">{formatUsd(detailDoc.total_amount_usd)}</strong></span>
            </div>
            <div className="overflow-x-auto rounded border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border-b px-2 py-1.5">Tovar</th>
                    <th className="border-b px-2 py-1.5 text-right">Soni</th>
                    <th className="border-b px-2 py-1.5 text-right">Narx ($)</th>
                    <th className="border-b px-2 py-1.5">S/N</th>
                  </tr>
                </thead>
                <tbody>
                  {detailDoc.items.map((it, i) => (
                    <tr key={it.id ?? i} className="border-b last:border-b-0">
                      <td className="px-2 py-1.5">{it.product_name ?? it.product}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{it.quantity}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{formatUsd(it.price_usd)}</td>
                      <td className="px-2 py-1.5 font-mono text-[11px]">
                        {it.serial_numbers?.length ? it.serial_numbers.join(", ") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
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
            setDocItems((prev) =>
              prev.map((row, i) =>
                i === quickProductRowIdx
                  ? { ...row, product: String(p.id), price_usd: p.cost_price_usd ?? row.price_usd }
                  : row
              )
            );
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
      {confirmState && (
        <ConfirmModal
          open
          message={confirmState.message}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => {
            confirmState.onConfirm();
            setConfirmState(null);
          }}
        />
      )}
    </div>
  );
};
