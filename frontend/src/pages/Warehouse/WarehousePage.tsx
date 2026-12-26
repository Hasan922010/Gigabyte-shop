import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowLeftRight,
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
import { productsApi, warehouseApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Modal } from "../../components/ui/Modal";
import { useAppStore } from "../../store/useAppStore";
import { toast } from "../../store/useToastStore";
import type { StockBalance, Warehouse, WarehouseDocType, WarehouseDocument } from "../../types";
import { formatUsd, formatUzs } from "../../utils/format";
import { DOC_STATUS_LABELS, DOC_TYPE_LABELS, translateLabel } from "../../utils/labels";
import { WarehouseDocDetail } from "./WarehouseDocDetail";
import { WarehouseDocForm } from "./WarehouseDocForm";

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

  const [whModal, setWhModal] = useState(false);
  const [editingWh, setEditingWh] = useState<Warehouse | null>(null);
  const [whName, setWhName] = useState("");
  const [whDefault, setWhDefault] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const [selectedDocType, setSelectedDocType] = useState<WarehouseDocType | null>(null);
  const [docCreating, setDocCreating] = useState(false);
  const [editingDoc, setEditingDoc] = useState<WarehouseDocument | null>(null);
  const [detailDoc, setDetailDoc] = useState<WarehouseDocument | null>(null);

  const canEditDoc = (d: WarehouseDocument) =>
    canManageDocs && (d.status === "DRAFT" || (d.status === "POSTED" && d.doc_type === "RECEIPT"));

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

  const { data: products = [], isLoading: productsLoading } = useQuery({
    queryKey: ["products", ""],
    queryFn: () => productsApi.list(""),
    enabled: view === "stock" || view === "docs",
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

  const postMutation = useMutation({
    mutationFn: (id: number) => warehouseApi.postDocument(id),
    onSuccess: (doc) => {
      toast.success(`Hujjat ${doc.doc_number} tasdiqlandi`);
      queryClient.invalidateQueries({ queryKey: ["warehouse-docs"] });
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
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
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <div
          className={`grid w-full gap-1 rounded-xl border border-slate-200 bg-white p-1 md:flex md:w-auto md:gap-2 md:rounded-none md:border-0 md:bg-transparent md:p-0 ${
            isAdmin ? "grid-cols-3" : "grid-cols-2"
          }`}
        >
          <button
            type="button"
            onClick={() => setView("stock")}
            className={`rounded-lg px-2 py-2 text-xs font-semibold md:rounded md:px-3 md:py-1.5 ${
              view === "stock" ? "bg-[#1E40AF] text-white" : "text-slate-700 md:border md:border-slate-300 md:bg-white"
            }`}
          >
            Qoldiqlar
          </button>
          <button
            type="button"
            onClick={() => {
              setView("docs");
              setSelectedDocType(null);
              setDocCreating(false);
              setEditingDoc(null);
              setDetailDoc(null);
            }}
            className={`rounded-lg px-2 py-2 text-xs font-semibold md:rounded md:px-3 md:py-1.5 ${
              view === "docs" ? "bg-[#1E40AF] text-white" : "text-slate-700 md:border md:border-slate-300 md:bg-white"
            }`}
          >
            Hujjatlar
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setView("warehouses")}
              className={`rounded-lg px-2 py-2 text-xs font-semibold md:rounded md:px-3 md:py-1.5 ${
                view === "warehouses" ? "bg-[#1E40AF] text-white" : "text-slate-700 md:border md:border-slate-300 md:bg-white"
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
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs md:w-64 md:rounded md:py-1.5"
            />
          )}
          {view === "docs" && canManageDocs && !docCreating && !editingDoc && !detailDoc && (
            <button
              type="button"
              onClick={() => setDocCreating(true)}
              className="flex w-full items-center justify-center gap-1 rounded-xl bg-[#1E40AF] px-3 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 md:w-auto md:rounded md:py-1.5"
            >
              <Plus className="h-3.5 w-3.5" /> Yangi hujjat
            </button>
          )}
          {view === "warehouses" && isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingWh(null);
                setWhName("");
                setWhDefault(false);
                setWhModal(true);
              }}
              className="flex w-full items-center justify-center gap-1 rounded-xl bg-[#1E40AF] px-3 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 md:w-auto md:rounded md:py-1.5"
            >
              <Plus className="h-3.5 w-3.5" /> Yangi ombor
            </button>
          )}
        </div>
      </div>

      {view === "stock" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-3 md:rounded md:border-slate-300">
              <p className="text-[10px] font-semibold uppercase text-slate-500 md:text-[11px] md:text-slate-600">Jami qoldiq</p>
              <p className="mt-1 font-mono text-sm font-bold text-slate-900 md:text-base">
                {stockValuation.totalUnits} dona
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3 md:rounded md:border-slate-300">
              <p className="truncate text-[10px] font-semibold uppercase text-slate-500 md:text-[11px] md:text-slate-600">
                Tannarx summasi
              </p>
              <p className="mt-1 truncate font-mono text-sm font-bold text-slate-900 md:text-base">
                {formatUsd(stockValuation.totalCostUsd)}
              </p>
              {shopRate > 0 && (
                <p className="truncate font-mono text-[10px] text-slate-500 md:text-[11px] md:text-slate-600">
                  {formatUzs(stockValuation.totalCostUzs)}
                </p>
              )}
            </div>
            <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-3 sm:col-span-1 md:rounded md:border-slate-300">
              <p className="text-[10px] font-semibold uppercase text-slate-500 md:text-[11px] md:text-slate-600">
                Sotuv narxi bo&apos;yicha summa
              </p>
              <p className="mt-1 font-mono text-sm font-bold text-[#1E40AF] md:text-base">
                {formatUsd(stockValuation.totalSellUsd)}
              </p>
              {shopRate > 0 && (
                <p className="font-mono text-[10px] text-slate-500 md:text-[11px] md:text-slate-600">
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

      {view === "docs" && !selectedDocType && !docCreating && !editingDoc && !detailDoc && (
        <div className="grid grid-cols-2 gap-2.5 md:gap-3 lg:grid-cols-3">
          {DOC_TYPE_CARDS.map((card) => {
            const count = documents.filter((d) => d.doc_type === card.type).length;
            return (
              <button
                key={card.type}
                type="button"
                onClick={() => setSelectedDocType(card.type)}
                className={`group flex flex-col items-start rounded-2xl border border-slate-200 border-t-2 ${card.accentClass} bg-white p-3.5 text-left shadow-xs transition-all active:scale-[0.99] hover:border-[#1E40AF] hover:shadow-md md:rounded-md md:border-slate-300 md:p-4`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="rounded-xl bg-slate-100 p-2 transition-colors group-hover:bg-blue-50 md:rounded">
                    {card.icon}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 md:px-2.5">
                    {count} ta
                  </span>
                </div>
                <h3 className="mt-2.5 text-xs font-bold text-slate-900 group-hover:text-[#1E40AF] md:mt-3 md:text-sm">
                  {card.label}
                </h3>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 md:text-xs md:text-slate-600">
                  {card.description}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {view === "docs" && selectedDocType && !docCreating && !editingDoc && !detailDoc && (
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
                    {canEditDoc(d) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingDoc(d);
                        }}
                        aria-label="Hujjatni tahrirlash"
                        title="Tahrirlash"
                        className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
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
              <button
                type="submit"
                className="rounded bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Saqlash
              </button>
            </div>
          </form>
        </Modal>
      )}

      {view === "docs" && (docCreating || editingDoc) && (
        <WarehouseDocForm
          key={editingDoc ? `edit-${editingDoc.id}` : "new"}
          initialDocType={editingDoc?.doc_type ?? selectedDocType ?? "RECEIPT"}
          editingDoc={editingDoc}
          defaultWarehouseId={activeWarehouseId}
          warehouses={warehouses}
          products={products}
          productsLoading={productsLoading}
          shopRate={shopRate}
          onClose={() => {
            setDocCreating(false);
            setEditingDoc(null);
          }}
        />
      )}

      {view === "docs" && detailDoc && (
        <WarehouseDocDetail
          doc={detailDoc}
          productMap={productMap}
          shopRate={shopRate}
          onEdit={
            canEditDoc(detailDoc)
              ? () => {
                  setEditingDoc(detailDoc);
                  setDetailDoc(null);
                }
              : undefined
          }
          onClose={() => setDetailDoc(null)}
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
