import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckSquare,
  Minus,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Search,
} from "lucide-react";
import { salesApi } from "../../api/endpoints";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { NumericInput } from "../../components/ui/NumericInput";
import { Badge, EmptyState } from "../../components/ui/primitives";
import { toast } from "../../store/useToastStore";
import type { Sale } from "../../types";
import { formatDateTime, formatUsd, formatUzs } from "../../utils/format";
import { SALE_STATUS_LABELS, translateLabel } from "../../utils/labels";

interface POSReceiptsPanelProps {
  hasOpenShift: boolean;
  onPrintReceipt: (sale: Sale) => void;
}

type StatusFilter = "ALL" | "COMPLETED" | "RETURNED";

export const POSReceiptsPanel: React.FC<POSReceiptsPanelProps> = ({
  hasOpenShift,
  onPrintReceipt,
}) => {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [selectedSaleId, setSelectedSaleId] = useState<number | null>(null);
  const [selectedQtyByItem, setSelectedQtyByItem] = useState<Record<number, number>>({});
  const [confirmState, setConfirmState] = useState<{
    message: string;
    items?: Array<{ sale_item_id: number; quantity: number }>;
  } | null>(null);

  const { data: receipts = [], isLoading } = useQuery({
    queryKey: ["receipts"],
    queryFn: salesApi.receipts,
  });

  const filteredReceipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return receipts.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      const itemsMatch = (r.items ?? []).some(
        (it) =>
          it.product_name.toLowerCase().includes(q) ||
          it.product_sku.toLowerCase().includes(q) ||
          (it.serial_number_str ?? "").toLowerCase().includes(q)
      );
      return (
        r.receipt_number.toLowerCase().includes(q) ||
        (r.customer_name ?? "").toLowerCase().includes(q) ||
        r.cashier_username.toLowerCase().includes(q) ||
        itemsMatch
      );
    });
  }, [receipts, search, statusFilter]);

  const selectedSale = useMemo(
    () => receipts.find((r) => r.id === selectedSaleId) ?? null,
    [receipts, selectedSaleId]
  );

  // Reset item selection whenever user switches to another receipt
  useEffect(() => {
    setSelectedQtyByItem({});
  }, [selectedSaleId]);

  const returnableItems = useMemo(() => {
    if (!selectedSale || selectedSale.status !== "COMPLETED") return [];
    return (selectedSale.items ?? []).filter(
      (it) => Math.max(0, it.quantity - (it.returned_quantity ?? 0)) > 0
    );
  }, [selectedSale]);

  const selectedReturnPayload = useMemo(() => {
    const list: Array<{ sale_item_id: number; quantity: number }> = [];
    for (const it of returnableItems) {
      const qty = selectedQtyByItem[it.id] ?? 0;
      const maxQty = Math.max(0, it.quantity - (it.returned_quantity ?? 0));
      if (qty > 0) {
        list.push({ sale_item_id: it.id, quantity: Math.min(qty, maxQty) });
      }
    }
    return list;
  }, [returnableItems, selectedQtyByItem]);

  const estimatedRefundUzs = useMemo(() => {
    if (!selectedSale || selectedReturnPayload.length === 0) return 0;
    const allItems = selectedSale.items ?? [];
    const remainingGross = allItems.reduce(
      (sum, it) => sum + Number(it.price_uzs) * Math.max(0, it.quantity - (it.returned_quantity ?? 0)),
      0
    );
    const reqById = new Map(selectedReturnPayload.map((x) => [x.sale_item_id, x.quantity]));
    const isFullRemainder = allItems.every(
      (it) => (it.returned_quantity ?? 0) + (reqById.get(it.id) ?? 0) >= it.quantity
    );
    if (isFullRemainder) return Number(selectedSale.total_uzs || 0);
    const selectedGross = allItems.reduce(
      (sum, it) => sum + Number(it.price_uzs) * (reqById.get(it.id) ?? 0),
      0
    );
    if (remainingGross <= 0) return 0;
    return Math.round((Number(selectedSale.total_uzs || 0) * selectedGross) / remainingGross);
  }, [selectedSale, selectedReturnPayload]);

  const returnMutation = useMutation({
    mutationFn: (payload: {
      saleId: number;
      items?: Array<{ sale_item_id: number; quantity: number }>;
    }) => salesApi.returnReceipt(payload.saleId, payload.items),
    onSuccess: (updatedSale) => {
      setSelectedQtyByItem({});
      setConfirmState(null);
      queryClient.invalidateQueries({ queryKey: ["receipts"] });
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success(
        updatedSale.status === "RETURNED"
          ? `Chek ${updatedSale.receipt_number} to'liq qaytarildi`
          : `Chek ${updatedSale.receipt_number} bo'yicha tanlangan tovarlar qaytarildi`
      );
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string }; detail?: string } } })
          ?.response?.data?.error?.message ??
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        "Tovarni qaytarishda xatolik";
      toast.error(msg);
      setConfirmState(null);
    },
  });

  const toggleItemSelection = (itemId: number, maxQty: number) => {
    setSelectedQtyByItem((prev) => {
      const next = { ...prev };
      if (next[itemId] && next[itemId] > 0) {
        delete next[itemId];
      } else {
        next[itemId] = maxQty;
      }
      return next;
    });
  };

  const setItemQty = (itemId: number, qty: number, maxQty: number) => {
    setSelectedQtyByItem((prev) => {
      const clamped = Math.max(0, Math.min(maxQty, Math.floor(qty)));
      const next = { ...prev };
      if (clamped <= 0) {
        delete next[itemId];
      } else {
        next[itemId] = clamped;
      }
      return next;
    });
  };

  const toggleSelectAllReturnable = () => {
    if (selectedReturnPayload.length === returnableItems.length && returnableItems.length > 0) {
      setSelectedQtyByItem({});
    } else {
      const all: Record<number, number> = {};
      for (const it of returnableItems) {
        all[it.id] = Math.max(0, it.quantity - (it.returned_quantity ?? 0));
      }
      setSelectedQtyByItem(all);
    }
  };

  const selectedUnitsCount = selectedReturnPayload.reduce((acc, x) => acc + x.quantity, 0);

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 print:hidden lg:grid-cols-12">
      {/* Left: Receipts list */}
      <div
        className={`${
          selectedSale ? "hidden lg:flex" : "flex"
        } min-h-0 flex-col gap-2 overflow-hidden rounded border border-slate-300 bg-white p-3 lg:col-span-5`}
      >
        <div className="relative shrink-0">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Chek №, mijoz yoki tovar bo'yicha qidirish..."
            className="w-full rounded border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs focus:border-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
          />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {(
            [
              ["ALL", "Barchasi"],
              ["COMPLETED", "Yakunlangan"],
              ["RETURNED", "Qaytarilgan"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                statusFilter === key
                  ? "bg-[#1E40AF] text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto font-mono text-[11px] text-slate-500">
            {filteredReceipts.length} ta chek
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
          {isLoading ? (
            <p className="py-8 text-center text-xs text-slate-500">Cheklar yuklanmoqda...</p>
          ) : filteredReceipts.length === 0 ? (
            <EmptyState
              icon={<Receipt className="h-6 w-6" />}
              title="Savdo cheklari topilmadi"
              description="Qidiruv yoki holat filtrini o'zgartiring"
            />
          ) : (
            filteredReceipts.map((sale) => {
              const isSelected = sale.id === selectedSaleId;
              const itemsCount = (sale.items ?? []).reduce((acc, it) => acc + it.quantity, 0);
              const returnedCount = (sale.items ?? []).reduce(
                (acc, it) => acc + (it.returned_quantity ?? 0),
                0
              );
              return (
                <button
                  key={sale.id}
                  type="button"
                  onClick={() => setSelectedSaleId(sale.id)}
                  className={`flex w-full flex-col gap-1 rounded border p-2.5 text-left transition-colors ${
                    isSelected
                      ? "border-[#1E40AF] bg-blue-50/60 ring-1 ring-[#1E40AF]"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {sale.receipt_number}
                    </span>
                    <div className="flex items-center gap-1">
                      {sale.status === "COMPLETED" && returnedCount > 0 && (
                        <Badge tone="warning">Qisman qaytdi</Badge>
                      )}
                      <Badge tone={sale.status === "COMPLETED" ? "success" : "danger"}>
                        {translateLabel(SALE_STATUS_LABELS, sale.status)}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span className="truncate">
                      {sale.customer_name ?? "Chakana mijoz"} • {sale.cashier_username}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">
                      {formatDateTime(sale.created_at)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-slate-500">
                      {(sale.items ?? []).length} xil / {itemsCount} dona
                    </span>
                    <span className="font-mono text-xs font-bold text-[#1E40AF]">
                      {formatUzs(sale.total_uzs)}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Selected receipt detail & item return */}
      <div
        className={`${
          selectedSale ? "flex" : "hidden lg:flex"
        } min-h-0 flex-col overflow-hidden rounded border border-slate-300 bg-white p-3 lg:col-span-7`}
      >
        {!selectedSale ? (
          <div className="flex flex-1 items-center justify-center py-12">
            <EmptyState
              icon={<Receipt className="h-7 w-7" />}
              title="Chek tanlanmagan"
              description="Tovarlar ro'yxatini ko'rish va qaytarib olish uchun chap tomondan savdo chekini tanlang"
            />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            {/* Receipt header */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedSaleId(null)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 lg:hidden"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Cheklar
                  </button>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-mono text-sm font-bold text-slate-900">
                        {selectedSale.receipt_number}
                      </h3>
                      <Badge tone={selectedSale.status === "COMPLETED" ? "success" : "danger"}>
                        {translateLabel(SALE_STATUS_LABELS, selectedSale.status)}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {formatDateTime(selectedSale.created_at)} • Kassir:{" "}
                      {selectedSale.cashier_username} • Mijoz:{" "}
                      {selectedSale.customer_name ?? "Chakana"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onPrintReceipt(selectedSale)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" /> Chop etish
                </button>
              </div>

              {/* Payment summary strip */}
              <div className="grid shrink-0 grid-cols-2 gap-2 rounded border border-slate-200 bg-slate-50 p-2 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-[10px] text-slate-500">Chek summasi</span>
                  <p className="font-mono font-bold text-[#1E40AF]">
                    {formatUzs(selectedSale.total_uzs)}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500">Naqd (UZS / USD)</span>
                  <p className="font-mono font-semibold text-slate-800">
                    {formatUzs(selectedSale.paid_cash_uzs)}
                    {Number(selectedSale.paid_cash_usd) > 0
                      ? ` / ${formatUsd(selectedSale.paid_cash_usd)}`
                      : ""}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500">Karta / O&apos;tkazma</span>
                  <p className="font-mono font-semibold text-slate-800">
                    {formatUzs(
                      Number(selectedSale.paid_card_uzs || 0) +
                        Number(selectedSale.paid_transfer_uzs || 0)
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500">Nasiya / Chegirma</span>
                  <p className="font-mono font-semibold text-slate-800">
                    {formatUzs(selectedSale.debt_uzs)}
                    {Number(selectedSale.discount_uzs) > 0
                      ? ` (−${formatUzs(selectedSale.discount_uzs)})`
                      : ""}
                  </p>
                </div>
              </div>

              {/* Sold items list */}
              <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                <div className="flex shrink-0 items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">
                    Sotilgan tovarlar ({(selectedSale.items ?? []).length})
                  </span>
                  {selectedSale.status === "COMPLETED" && returnableItems.length > 0 && (
                    <button
                      type="button"
                      onClick={toggleSelectAllReturnable}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E40AF] hover:underline"
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      {selectedReturnPayload.length === returnableItems.length
                        ? "Tanlovni bekor qilish"
                        : "Barchasini belgilash"}
                    </button>
                  )}
                </div>

                <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                  {(selectedSale.items ?? []).map((item) => {
                    const returnedQty = item.returned_quantity ?? 0;
                    const remainingQty = Math.max(0, item.quantity - returnedQty);
                    const canReturn = selectedSale.status === "COMPLETED" && remainingQty > 0;
                    const chosenQty = selectedQtyByItem[item.id] ?? 0;
                    const isChecked = chosenQty > 0;

                    return (
                      <div
                        key={item.id}
                        className={`rounded border p-2.5 text-xs transition-colors ${
                          isChecked
                            ? "border-red-400 bg-red-50/40"
                            : !canReturn
                              ? "border-slate-200 bg-slate-50 opacity-70"
                              : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                            <input
                              type="checkbox"
                              disabled={!canReturn}
                              checked={isChecked}
                              onChange={() => toggleItemSelection(item.id, remainingQty)}
                              className="mt-0.5 h-4 w-4 shrink-0 accent-red-600"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-slate-900">{item.product_name}</p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] text-slate-600">
                                <span>{item.product_sku}</span>
                                {item.serial_number_str && (
                                  <span className="rounded bg-slate-100 px-1 text-[10px]">
                                    S/N: {item.serial_number_str}
                                  </span>
                                )}
                                <span>
                                  {formatUzs(item.price_uzs)} × {item.quantity} dona
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                {returnedQty > 0 && (
                                  <Badge tone="danger">Qaytarilgan: {returnedQty} dona</Badge>
                                )}
                                {canReturn && (
                                  <Badge tone="info">Qaytarish mumkin: {remainingQty} dona</Badge>
                                )}
                                {!canReturn && selectedSale.status === "COMPLETED" && (
                                  <Badge tone="neutral">To&apos;liq qaytarilgan</Badge>
                                )}
                              </div>
                            </div>
                          </label>

                          <div className="shrink-0 text-right font-mono">
                            <p className="font-bold text-slate-900">
                              {formatUzs(Number(item.price_uzs) * item.quantity)}
                            </p>
                          </div>
                        </div>

                        {canReturn && isChecked && remainingQty > 1 && (
                          <div className="mt-2 flex items-center justify-between gap-2 border-t border-red-200/70 pt-2">
                            <span className="text-[11px] font-medium text-red-800">
                              Qaytariladigan soni:
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label="Qaytarish sonini kamaytirish"
                                onClick={() => setItemQty(item.id, chosenQty - 1, remainingQty)}
                                className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white hover:bg-slate-100"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <NumericInput
                                allowDecimal={false}
                                aria-label={`${item.product_name} qaytarish soni`}
                                value={chosenQty}
                                onValueChange={(val) =>
                                  setItemQty(item.id, Number(val || 0), remainingQty)
                                }
                                className="h-7 w-14 rounded border border-slate-300 bg-white text-center font-mono text-xs font-bold"
                              />
                              <button
                                type="button"
                                aria-label="Qaytarish sonini oshirish"
                                onClick={() => setItemQty(item.id, chosenQty + 1, remainingQty)}
                                className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white hover:bg-slate-100"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

            {/* Bottom Return Action Bar */}
            {selectedSale.status === "COMPLETED" && returnableItems.length > 0 && (
              <div className="shrink-0 space-y-2 border-t border-slate-200 pt-2.5 text-xs">
                {!hasOpenShift && (
                  <p className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                    Tovarni qaytarib olish uchun avval yuqoridan kassa smenasini oching.
                  </p>
                )}

                {selectedReturnPayload.length > 0 && (
                  <div className="flex items-center justify-between rounded border border-red-200 bg-red-50/70 px-3 py-2">
                    <span className="font-medium text-red-900">
                      Tanlandi: {selectedReturnPayload.length} xil / {selectedUnitsCount} dona
                    </span>
                    <span className="font-mono text-sm font-bold text-red-700">
                      Qaytarish: {formatUzs(estimatedRefundUzs)}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={!hasOpenShift || returnMutation.isPending}
                    onClick={() =>
                      setConfirmState({
                        message: `Chek ${selectedSale.receipt_number} bo'yicha qolgan barcha tovarlar (${formatUzs(selectedSale.total_uzs)}) to'liq qaytarilsinmi?`,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Butun chekni qaytarish
                  </button>
                  <button
                    type="button"
                    disabled={
                      !hasOpenShift ||
                      selectedReturnPayload.length === 0 ||
                      returnMutation.isPending
                    }
                    onClick={() =>
                      setConfirmState({
                        message: `Tanlangan ${selectedReturnPayload.length} xil (${selectedUnitsCount} dona) tovar qaytarilsinmi? Taxminiy summa: ${formatUzs(estimatedRefundUzs)}.`,
                        items: selectedReturnPayload,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded bg-red-600 px-3.5 py-1.5 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Tanlanganlarni qaytarish ({selectedUnitsCount})
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {confirmState && selectedSale && (
        <ConfirmModal
          open
          title="Tovarni qaytarib olish"
          message={confirmState.message}
          confirmText="Ha, qaytarish"
          isPending={returnMutation.isPending}
          onCancel={() => setConfirmState(null)}
          onConfirm={() =>
            returnMutation.mutate({
              saleId: selectedSale.id,
              items: confirmState.items,
            })
          }
        />
      )}
    </div>
  );
};
