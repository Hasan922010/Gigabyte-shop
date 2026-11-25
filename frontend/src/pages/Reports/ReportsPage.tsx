import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowLeftRight,
  ClipboardCheck,
  Download,
  Package,
  Printer,
  Scale,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { productsApi, salesApi, warehouseApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import { CardDetailModal, type CardDetailData } from "../../components/ui/CardDetailModal";
import { useAppStore } from "../../store/useAppStore";
import type {
  CashMovement,
  CounterpartyHistoryItem,
  Customer,
  Product,
  Sale,
  StockBalance,
  Supplier,
} from "../../types";
import { formatDateTime, formatUsd, formatUzs } from "../../utils/format";
import {
  CASH_MOVEMENT_LABELS,
  HISTORY_KIND_LABELS,
  SALE_STATUS_LABELS,
  translateLabel,
} from "../../utils/labels";
import { downloadXlsx } from "../../utils/xlsx";

type ReportType = "sales" | "products_profit" | "inventory" | "debts" | "cashflow" | "reconciliation";

function toDateInput(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function inDateRange(iso: string, from: string, to: string): boolean {
  const day = iso.slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
}

function classifyReconciliationRow(
  h: CounterpartyHistoryItem,
  partyType: "customer" | "supplier"
): { debetUzs: number; kreditUzs: number; debetUsd: number; kreditUsd: number } {
  const uzs = Number(h.amount_uzs || 0);
  const usd = Number(h.amount_usd || 0);
  if (partyType === "customer") {
    // Only DebtLedger entries affect customer debt balance (avoid double-counting Sale + DEBT_ADDED)
    if (h.kind === "DEBT_ADDED") return { debetUzs: uzs, kreditUzs: 0, debetUsd: 0, kreditUsd: 0 };
    if (h.kind === "DEBT_PAID" || h.kind === "RETURN_CREDIT") {
      return { debetUzs: 0, kreditUzs: uzs, debetUsd: 0, kreditUsd: 0 };
    }
    return { debetUzs: 0, kreditUzs: 0, debetUsd: 0, kreditUsd: 0 };
  }
  if (h.kind === "SUPPLIER_PAY" || h.kind === "RETURN_OUT" || h.kind === "OUTBOUND") {
    return { debetUzs: uzs, kreditUzs: 0, debetUsd: usd, kreditUsd: 0 };
  }
  if (h.kind === "RECEIPT" || h.kind === "SUPPLIER_ACCRUE") {
    return { debetUzs: 0, kreditUzs: uzs, debetUsd: 0, kreditUsd: usd };
  }
  return { debetUzs: 0, kreditUzs: 0, debetUsd: 0, kreditUsd: 0 };
}

export const ReportsPage: React.FC = () => {
  const activeWarehouseId = useAppStore((s) => s.activeWarehouseId);
  const shopRate = useAppStore((s) => s.shopRate);
  const [activeReport, setActiveReport] = useState<ReportType | null>(null);
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [partyType, setPartyType] = useState<"customer" | "supplier">("customer");
  const [partyId, setPartyId] = useState<number | "">("");
  const [cardDetail, setCardDetail] = useState<CardDetailData | null>(null);

  const today = toDateInput(new Date());
  const monthAgo = toDateInput(new Date(Date.now() - 29 * 86400_000));
  const [dateFrom, setDateFrom] = useState(monthAgo);
  const [dateTo, setDateTo] = useState(today);

  const { data: receipts = [] } = useQuery({ queryKey: ["receipts"], queryFn: salesApi.receipts });
  const { data: products = [] } = useQuery({ queryKey: ["products"], queryFn: () => productsApi.list() });
  const { data: stock = [] } = useQuery({
    queryKey: ["stock", activeWarehouseId],
    queryFn: () => warehouseApi.stock(activeWarehouseId ?? undefined),
  });
  const { data: customers = [] } = useQuery({ queryKey: ["customers"], queryFn: () => salesApi.customers() });
  const { data: suppliers = [] } = useQuery({ queryKey: ["suppliers"], queryFn: () => salesApi.suppliers() });
  const { data: cashMovements = [] } = useQuery({
    queryKey: ["cash-movements"],
    queryFn: salesApi.cashMovements,
  });
  const { data: shifts = [] } = useQuery({
    queryKey: ["shifts"],
    queryFn: salesApi.shifts,
  });
  const { data: partyHistory = [], isFetching: isPartyLoading } = useQuery({
    queryKey: ["reconciliation-history", partyType, partyId],
    queryFn: () =>
      partyType === "customer"
        ? salesApi.customerHistory(Number(partyId))
        : salesApi.supplierHistory(Number(partyId)),
    enabled: activeReport === "reconciliation" && partyId !== "",
  });

  const productMap = useMemo(() => {
    const m = new Map<number, Product>();
    for (const p of products) m.set(p.id, p);
    return m;
  }, [products]);

  const filteredReceipts = useMemo(
    () => receipts.filter((r) => inDateRange(r.created_at, dateFrom, dateTo)),
    [receipts, dateFrom, dateTo]
  );

  const completedReceipts = useMemo(
    () => filteredReceipts.filter((r) => r.status === "COMPLETED"),
    [filteredReceipts]
  );

  const salesSummary = useMemo(() => {
    let totalUzs = 0;
    let discountUzs = 0;
    let cashUzs = 0;
    let cashUsd = 0;
    let cardUzs = 0;
    let transferUzs = 0;
    let debtUzs = 0;
    for (const s of completedReceipts) {
      totalUzs += Number(s.total_uzs);
      discountUzs += Number(s.discount_uzs);
      cashUzs += Number(s.paid_cash_uzs);
      cashUsd += Number(s.paid_cash_usd);
      cardUzs += Number(s.paid_card_uzs);
      transferUzs += Number(s.paid_transfer_uzs);
      debtUzs += Number(s.debt_uzs);
    }
    const avgCheck = completedReceipts.length ? totalUzs / completedReceipts.length : 0;
    const returnedCount = filteredReceipts.length - completedReceipts.length;
    return { totalUzs, discountUzs, cashUzs, cashUsd, cardUzs, transferUzs, debtUzs, avgCheck, returnedCount };
  }, [completedReceipts, filteredReceipts.length]);

  const productProfitRows = useMemo(() => {
    const map = new Map<
      number,
      { id: number; name: string; sku: string; qty: number; revenueUzs: number; costUsd: number; revenueUsd: number }
    >();
    for (const sale of completedReceipts) {
      const items = sale.items ?? [];
      const itemsSubtotal = items.reduce((acc, it) => acc + Number(it.price_uzs) * it.quantity, 0);
      const scale = itemsSubtotal > 0 ? Number(sale.total_uzs) / itemsSubtotal : 1;
      for (const item of items) {
        const prod = productMap.get(item.product);
        const cur = map.get(item.product) ?? {
          id: item.product,
          name: item.product_name || prod?.name || `Tovar #${item.product}`,
          sku: prod?.sku ?? "—",
          qty: 0,
          revenueUzs: 0,
          costUsd: 0,
          revenueUsd: 0,
        };
        cur.qty += item.quantity;
        cur.revenueUzs += Number(item.price_uzs) * item.quantity * scale;
        cur.revenueUsd += Number(item.price_usd) * item.quantity * scale;
        cur.costUsd += Number(item.cost_usd ?? prod?.cost_price_usd ?? 0) * item.quantity;
        map.set(item.product, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.revenueUzs - a.revenueUzs);
  }, [completedReceipts, productMap]);

  const inventorySummary = useMemo(() => {
    let totalUnits = 0;
    let totalCostUsd = 0;
    let totalSellUsd = 0;
    let lowCount = 0;
    const rows = stock.map((s) => {
      const prod = productMap.get(s.product);
      const costUsd = Number(prod?.cost_price_usd ?? 0) * s.quantity;
      const sellUsd = Number(prod?.selling_price_usd ?? 0) * s.quantity;
      totalUnits += s.quantity;
      totalCostUsd += costUsd;
      totalSellUsd += sellUsd;
      if (s.quantity <= 3) lowCount += 1;
      return { ...s, costUsd, sellUsd };
    });
    return {
      totalUnits,
      totalCostUsd,
      totalSellUsd,
      lowCount,
      rows: onlyLowStock ? rows.filter((r) => r.quantity <= 3) : rows,
    };
  }, [stock, productMap, onlyLowStock]);

  const filteredMovements = useMemo(
    () => cashMovements.filter((m) => inDateRange(m.created_at, dateFrom, dateTo)),
    [cashMovements, dateFrom, dateTo]
  );

  const cashFlowSummary = useMemo(() => {
    let inUzs = 0;
    let outUzs = 0;
    let inUsd = 0;
    let outUsd = 0;
    for (const m of filteredMovements) {
      const uzs = Number(m.amount_uzs || 0);
      const usd = Number(m.amount_usd || 0);
      if (m.movement_type === "CASH_OUT" || m.movement_type === "REFUND_OUT") {
        outUzs += uzs;
        outUsd += usd;
      } else {
        inUzs += uzs;
        inUsd += usd;
      }
    }
    return { inUzs, outUzs, netUzs: inUzs - outUzs, inUsd, outUsd, netUsd: inUsd - outUsd };
  }, [filteredMovements]);

  const debtorCustomers = useMemo(() => customers.filter((c) => Number(c.debt_uzs) > 0), [customers]);
  const creditorSuppliers = useMemo(
    () => suppliers.filter((s) => Number(s.debt_uzs) > 0 || Number(s.debt_usd) > 0),
    [suppliers]
  );

  const cashRegisterSummary = useMemo(() => {
    const openShifts = shifts.filter((s) => s.status === "OPEN");
    const earliestShift =
      shifts.length > 0
        ? shifts.reduce((min, s) => (s.id < min.id ? s : min), shifts[0])
        : null;
    let availUzs = earliestShift ? Number(earliestShift.opening_cash_uzs || 0) : 0;
    let availUsd = 0;
    for (const m of cashMovements) {
      const uzs = Number(m.amount_uzs || 0);
      const usd = Number(m.amount_usd || 0);
      if (m.movement_type === "CASH_OUT" || m.movement_type === "REFUND_OUT") {
        availUzs -= uzs;
        availUsd -= usd;
      } else {
        availUzs += uzs;
        availUsd += usd;
      }
    }
    return { openCount: openShifts.length, availUzs, availUsd, isClosedFallback: false };
  }, [shifts, cashMovements]);

  const selectedParty = useMemo(() => {
    if (partyId === "") return null;
    if (partyType === "customer") return customers.find((c) => c.id === Number(partyId)) ?? null;
    return suppliers.find((s) => s.id === Number(partyId)) ?? null;
  }, [partyType, partyId, customers, suppliers]);

  const filteredPartyHistory = useMemo(
    () => partyHistory.filter((h) => inDateRange(h.date, dateFrom, dateTo)),
    [partyHistory, dateFrom, dateTo]
  );

  const reconciliationSummary = useMemo(() => {
    let debetUzs = 0;
    let kreditUzs = 0;
    let debetUsd = 0;
    let kreditUsd = 0;
    for (const h of filteredPartyHistory) {
      const c = classifyReconciliationRow(h, partyType);
      debetUzs += c.debetUzs;
      kreditUzs += c.kreditUzs;
      debetUsd += c.debetUsd;
      kreditUsd += c.kreditUsd;
    }
    return { debetUzs, kreditUzs, debetUsd, kreditUsd };
  }, [filteredPartyHistory, partyType]);

  const openCashBalanceDetail = () => {
    const earliestShift =
      shifts.length > 0
        ? shifts.reduce((min, s) => (s.id < min.id ? s : min), shifts[0])
        : null;
    const rows: Array<Array<string | number>> = [];
    if (earliestShift) {
      rows.push([
        formatDateTime(earliestShift.opened_at),
        `Smena #${earliestShift.id} (Boshlang'ich qoldiq)`,
        Number(earliestShift.opening_cash_uzs || 0),
        0,
        `Kassir: ${earliestShift.cashier_username}`,
      ]);
    }
    for (const m of cashMovements) {
      const isOut = m.movement_type === "CASH_OUT" || m.movement_type === "REFUND_OUT";
      const sign = isOut ? -1 : 1;
      rows.push([
        formatDateTime(m.created_at),
        `${translateLabel(CASH_MOVEMENT_LABELS, m.movement_type)} (Smena #${m.shift})`,
        sign * Number(m.amount_uzs || 0),
        sign * Number(m.amount_usd || 0),
        m.note || "—",
      ]);
    }
    setCardDetail({
      title: "Kassa qoldig'i — Hisob-kitob tafsiloti",
      subtitle: `Jami: ${formatUzs(cashRegisterSummary.availUzs)} / ${formatUsd(cashRegisterSummary.availUsd)}`,
      filename: "kassa-qoldigi-tafsiloti.xlsx",
      headers: ["Sana / Vaqt", "Manba / Amal", "UZS (+/-)", "USD (+/-)", "Izoh"],
      rows,
    });
  };

  const setPreset = (days: number | null) => {
    if (days === null) {
      setDateFrom("");
      setDateTo("");
      return;
    }
    const end = new Date();
    const start = new Date(Date.now() - days * 86400_000);
    setDateFrom(toDateInput(start));
    setDateTo(toDateInput(end));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-white px-3 py-2">
        <div className="flex items-center gap-2">
          {activeReport && (
            <button
              type="button"
              onClick={() => setActiveReport(null)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Hisobotlar
            </button>
          )}
          <h2 className="text-sm font-bold text-slate-900">
            {activeReport === null
              ? "Hisobotlar markazi"
              : activeReport === "sales"
                ? "Savdo va to'lovlar hisoboti"
                : activeReport === "products_profit"
                  ? "Top tovarlar va foyda hisoboti"
                  : activeReport === "inventory"
                    ? "Ombor baholash va qoldiqlar"
                    : activeReport === "debts"
                      ? "Debitor va Kreditor qarzdorlik"
                      : activeReport === "cashflow"
                        ? "Kassa pul oqimi (Kirim / Chiqim)"
                        : "Kassa va Kontragentlar akt-sverkasi"}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setPreset(0)}
            className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50"
          >
            Bugun
          </button>
          <button
            type="button"
            onClick={() => setPreset(6)}
            className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50"
          >
            7 kun
          </button>
          <button
            type="button"
            onClick={() => setPreset(29)}
            className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50"
          >
            30 kun
          </button>
          <button
            type="button"
            onClick={() => setPreset(null)}
            className="rounded border border-slate-300 px-2 py-1 hover:bg-slate-50"
          >
            Barchasi
          </button>
          <input
            type="date"
            aria-label="Boshlanish sanasi"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded border border-slate-300 px-2 py-1 font-mono text-xs"
          />
          <span className="text-slate-500">—</span>
          <input
            type="date"
            aria-label="Tugash sanasi"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded border border-slate-300 px-2 py-1 font-mono text-xs"
          />
        </div>
      </div>

      {activeReport === null && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveReport("sales")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-[#1E40AF] bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-blue-50 p-2 text-[#1E40AF]">
                <TrendingUp className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {completedReceipts.length} ta chek
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Savdo va To&apos;lovlar
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-600">
              Jami: {formatUzs(salesSummary.totalUzs)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveReport("products_profit")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-emerald-600 bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-emerald-50 p-2 text-emerald-700">
                <Wallet className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {productProfitRows.length} tur
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Top Tovarlar va Foyda
            </h3>
            <p className="mt-1 text-xs text-slate-600">Eng ko&apos;p sotilgan tovarlar va marja</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveReport("inventory")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-[#1E40AF] bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-blue-50 p-2 text-[#1E40AF]">
                <Package className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {inventorySummary.totalUnits} dona
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Ombor baholash va Qoldiqlar
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-600">
              Tannarx: {formatUsd(inventorySummary.totalCostUsd)} • Kam: {inventorySummary.lowCount} ta
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveReport("debts")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-red-600 bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-red-50 p-2 text-red-700">
                <Scale className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {debtorCustomers.length} / {creditorSuppliers.length}
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Debitor va Kreditor qarzlar
            </h3>
            <p className="mt-1 text-xs text-slate-600">Mijozlar va ta&apos;minotchilar qarzdorligi</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveReport("cashflow")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-indigo-600 bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-indigo-50 p-2 text-indigo-700">
                <ArrowLeftRight className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {filteredMovements.length} ta
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Kassa pul oqimi
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-600">
              Sof oqim: {formatUzs(cashFlowSummary.netUzs)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveReport("reconciliation")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-teal-600 bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-teal-50 p-2 text-teal-700">
                <ClipboardCheck className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {cashRegisterSummary.openCount > 0 ? "Smena ochiq" : "Smena yopiq"}
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Kassa va Kontragentlar akt-sverkasi
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-600">
              Kassa: {formatUzs(cashRegisterSummary.availUzs)} / {formatUsd(cashRegisterSummary.availUsd)}
            </p>
          </button>
        </div>
      )}

      {activeReport === "sales" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button
              type="button"
              onClick={() =>
                setCardDetail({
                  title: "Jami savdo tafsiloti",
                  subtitle: `${completedReceipts.length} ta COMPLETED chek`,
                  filename: "jami-savdo-tafsiloti.xlsx",
                  headers: ["Sana", "Chek №", "Mijoz", "Kassir", "Jami (UZS)"],
                  rows: completedReceipts.map((r) => [
                    formatDateTime(r.created_at),
                    r.receipt_number,
                    r.customer_name ?? "Chakana",
                    r.cashier_username,
                    Number(r.total_uzs),
                  ]),
                })
              }
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">Jami savdo</p>
              <p className="font-mono text-base font-bold text-[#1E40AF]">{formatUzs(salesSummary.totalUzs)}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">Tafsilot uchun bosing</p>
            </button>
            <button
              type="button"
              onClick={() =>
                setCardDetail({
                  title: "O'rtacha chek tafsiloti",
                  subtitle: `Formula: ${formatUzs(salesSummary.totalUzs)} / ${completedReceipts.length} ta chek = ${formatUzs(salesSummary.avgCheck)}`,
                  filename: "ortacha-chek-tafsiloti.xlsx",
                  headers: ["Chek №", "Sana", "Summa (UZS)"],
                  rows: completedReceipts.map((r) => [
                    r.receipt_number,
                    formatDateTime(r.created_at),
                    Number(r.total_uzs),
                  ]),
                })
              }
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">O&apos;rtacha chek</p>
              <p className="font-mono text-base font-bold text-slate-900">{formatUzs(salesSummary.avgCheck)}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">Tafsilot uchun bosing</p>
            </button>
            <button
              type="button"
              onClick={() =>
                setCardDetail({
                  title: "Naqd to'lovlar tafsiloti (UZS / USD)",
                  subtitle: `Jami: ${formatUzs(salesSummary.cashUzs)} / ${formatUsd(salesSummary.cashUsd)}`,
                  filename: "naqd-tolovlar-tafsiloti.xlsx",
                  headers: ["Chek №", "Sana", "Naqd UZS", "Naqd USD"],
                  rows: completedReceipts
                    .filter((r) => Number(r.paid_cash_uzs) > 0 || Number(r.paid_cash_usd) > 0)
                    .map((r) => [
                      r.receipt_number,
                      formatDateTime(r.created_at),
                      Number(r.paid_cash_uzs),
                      Number(r.paid_cash_usd),
                    ]),
                })
              }
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">Naqd (UZS / USD)</p>
              <p className="font-mono text-xs font-bold text-emerald-700">
                {formatUzs(salesSummary.cashUzs)} / {formatUsd(salesSummary.cashUsd)}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-400">Tafsilot uchun bosing</p>
            </button>
            <button
              type="button"
              onClick={() =>
                setCardDetail({
                  title: "Karta / O'tkazma / Nasiya tafsiloti",
                  subtitle: `Karta+O'tkazma: ${formatUzs(salesSummary.cardUzs + salesSummary.transferUzs)} • Nasiya: ${formatUzs(salesSummary.debtUzs)}`,
                  filename: "karta-otkazma-nasiya.xlsx",
                  headers: ["Chek №", "Mijoz", "Karta (UZS)", "O'tkazma (UZS)", "Nasiya (UZS)"],
                  rows: completedReceipts
                    .filter(
                      (r) =>
                        Number(r.paid_card_uzs) > 0 ||
                        Number(r.paid_transfer_uzs) > 0 ||
                        Number(r.debt_uzs) > 0
                    )
                    .map((r) => [
                      r.receipt_number,
                      r.customer_name ?? "Chakana",
                      Number(r.paid_card_uzs),
                      Number(r.paid_transfer_uzs),
                      Number(r.debt_uzs),
                    ]),
                })
              }
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">Karta / O&apos;tkazma / Nasiya</p>
              <p className="font-mono text-xs font-bold text-slate-900">
                {formatUzs(salesSummary.cardUzs + salesSummary.transferUzs)} / {formatUzs(salesSummary.debtUzs)}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-400">Tafsilot uchun bosing</p>
            </button>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                downloadXlsx(
                  `savdo-hisoboti-${dateFrom || "all"}.xlsx`,
                  ["Sana", "Chek №", "Kassir", "Mijoz", "Jami (UZS)", "Nasiya (UZS)", "Holat"],
                  filteredReceipts.map((r) => [
                    formatDateTime(r.created_at),
                    r.receipt_number,
                    r.cashier_username,
                    r.customer_name ?? "Chakana",
                    Number(r.total_uzs),
                    Number(r.debt_uzs),
                    translateLabel(SALE_STATUS_LABELS, r.status),
                  ])
                )
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> XLSX yuklab olish
            </button>
          </div>
          <DataGrid<Sale>
            rows={filteredReceipts}
            getRowKey={(r) => r.id}
            columns={[
              { key: "date", header: "Sana", render: (r) => formatDateTime(r.created_at) },
              { key: "num", header: "Chek №", render: (r) => r.receipt_number },
              { key: "cashier", header: "Kassir", render: (r) => r.cashier_username },
              { key: "cust", header: "Mijoz", render: (r) => r.customer_name ?? "—" },
              { key: "total", header: "Jami", align: "right", render: (r) => formatUzs(r.total_uzs) },
              { key: "debt", header: "Nasiya", align: "right", render: (r) => formatUzs(r.debt_uzs) },
              { key: "status", header: "Holat", render: (r) => translateLabel(SALE_STATUS_LABELS, r.status) },
            ]}
          />
        </div>
      )}

      {activeReport === "products_profit" && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() =>
                downloadXlsx(
                  `tovar-foyda-${dateFrom || "all"}.xlsx`,
                  ["Artikul", "Tovar", "Sotilgan soni", "Tushum (UZS)", "Tannarx ($)", "Foyda ($)"],
                  productProfitRows.map((p) => [
                    p.sku,
                    p.name,
                    p.qty,
                    Math.round(p.revenueUzs),
                    Number(p.costUsd.toFixed(2)),
                    Number((p.revenueUsd - p.costUsd).toFixed(2)),
                  ])
                )
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> XLSX yuklab olish
            </button>
          </div>
          <DataGrid
            rows={productProfitRows}
            getRowKey={(r) => r.id}
            emptyText="Tanlangan davrda sotilgan tovarlar yo'q"
            columns={[
              { key: "sku", header: "Artikul", render: (r) => r.sku },
              { key: "name", header: "Tovar", render: (r) => r.name },
              { key: "qty", header: "Sotildi", align: "right", render: (r) => `${r.qty} dona` },
              { key: "rev", header: "Tushum (UZS)", align: "right", render: (r) => formatUzs(r.revenueUzs) },
              { key: "cost", header: "Tannarx ($)", align: "right", render: (r) => formatUsd(r.costUsd) },
              {
                key: "profit",
                header: "Foyda (FIFO, $)",
                align: "right",
                render: (r) => (
                  <span className={r.revenueUsd - r.costUsd >= 0 ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>
                    {formatUsd(r.revenueUsd - r.costUsd)}
                  </span>
                ),
              },
            ]}
          />
        </div>
      )}

      {activeReport === "inventory" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded border border-slate-300 bg-white p-3">
              <p className="text-[11px] text-slate-600">Jami qoldiq</p>
              <p className="font-mono text-base font-bold text-slate-900">{inventorySummary.totalUnits} dona</p>
            </div>
            <div className="rounded border border-slate-300 bg-white p-3">
              <p className="text-[11px] text-slate-600">Tannarx qiymati</p>
              <p className="font-mono text-base font-bold text-slate-900">{formatUsd(inventorySummary.totalCostUsd)}</p>
            </div>
            <div className="rounded border border-slate-300 bg-white p-3">
              <p className="text-[11px] text-slate-600">Sotuv qiymati</p>
              <p className="font-mono text-base font-bold text-[#1E40AF]">
                {formatUsd(inventorySummary.totalSellUsd)}
                {shopRate ? ` (${formatUzs(inventorySummary.totalSellUsd * shopRate)})` : ""}
              </p>
            </div>
            <div className="rounded border border-slate-300 bg-white p-3">
              <p className="text-[11px] text-slate-600">Kam qolganlar (&le; 3)</p>
              <p className="font-mono text-base font-bold text-red-700">{inventorySummary.lowCount} ta</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={onlyLowStock}
                onChange={(e) => setOnlyLowStock(e.target.checked)}
              />
              Faqat kam qolgan tovarlar (&le; 3 dona)
            </label>
            <button
              type="button"
              onClick={() =>
                downloadXlsx(
                  "ombor-baholash.xlsx",
                  ["Ombor", "Artikul", "Tovar", "Qoldiq", "Tannarx ($)", "Sotuv ($)"],
                  inventorySummary.rows.map((r) => [
                    r.warehouse_name,
                    r.product_sku,
                    r.product_name,
                    r.quantity,
                    Number(r.costUsd.toFixed(2)),
                    Number(r.sellUsd.toFixed(2)),
                  ])
                )
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> XLSX yuklab olish
            </button>
          </div>
          <DataGrid<StockBalance & { costUsd: number; sellUsd: number }>
            rows={inventorySummary.rows}
            getRowKey={(s) => s.id}
            columns={[
              { key: "wh", header: "Ombor", render: (s) => s.warehouse_name },
              { key: "sku", header: "Artikul", render: (s) => s.product_sku },
              { key: "name", header: "Tovar", render: (s) => s.product_name },
              { key: "qty", header: "Qoldiq", align: "right", render: (s) => s.quantity },
              { key: "cost", header: "Tannarx ($)", align: "right", render: (s) => formatUsd(s.costUsd) },
              { key: "sell", header: "Sotuv ($)", align: "right", render: (s) => formatUsd(s.sellUsd) },
            ]}
          />
        </div>
      )}

      {activeReport === "debts" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-700">
              Mijozlar qarzi (Debitorlik) — {formatUzs(debtorCustomers.reduce((a, c) => a + Number(c.debt_uzs), 0))}
            </h3>
            <DataGrid<Customer>
              rows={debtorCustomers}
              getRowKey={(c) => c.id}
              emptyText="Qarzdor mijozlar yo'q"
              columns={[
                { key: "name", header: "Mijoz", render: (c) => c.full_name },
                { key: "phone", header: "Telefon", render: (c) => c.phone },
                { key: "debt", header: "Qarz (UZS)", align: "right", render: (c) => formatUzs(c.debt_uzs) },
              ]}
            />
          </div>
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase text-slate-700">
              Ta&apos;minotchilarga qarz (Kreditorlik)
            </h3>
            <DataGrid<Supplier>
              rows={creditorSuppliers}
              getRowKey={(s) => s.id}
              emptyText="Ta'minotchilar oldida qarz yo'q"
              columns={[
                { key: "name", header: "Ta'minotchi", render: (s) => s.full_name },
                { key: "uzs", header: "Qarz (UZS)", align: "right", render: (s) => formatUzs(s.debt_uzs) },
                { key: "usd", header: "Qarz (USD)", align: "right", render: (s) => formatUsd(s.debt_usd) },
              ]}
            />
          </div>
        </div>
      )}

      {activeReport === "cashflow" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() =>
                setCardDetail({
                  title: "Jami kirim tafsiloti",
                  subtitle: `Tanlangan davr: ${formatUzs(cashFlowSummary.inUzs)} / ${formatUsd(cashFlowSummary.inUsd)}`,
                  filename: "kassa-kirim-tafsiloti.xlsx",
                  headers: ["Sana / Vaqt", "Smena", "Turi", "UZS", "USD", "Izoh"],
                  rows: filteredMovements
                    .filter((m) => m.movement_type !== "CASH_OUT" && m.movement_type !== "REFUND_OUT")
                    .map((m) => [
                      formatDateTime(m.created_at),
                      `#${m.shift}`,
                      translateLabel(CASH_MOVEMENT_LABELS, m.movement_type),
                      Number(m.amount_uzs),
                      Number(m.amount_usd),
                      m.note || "—",
                    ]),
                })
              }
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">Jami kirim</p>
              <p className="font-mono text-base font-bold text-emerald-700">{formatUzs(cashFlowSummary.inUzs)}</p>
              <p className="font-mono text-xs text-emerald-700">{formatUsd(cashFlowSummary.inUsd)}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">Tafsilot uchun bosing</p>
            </button>
            <button
              type="button"
              onClick={() =>
                setCardDetail({
                  title: "Jami chiqim tafsiloti",
                  subtitle: `Tanlangan davr: ${formatUzs(cashFlowSummary.outUzs)} / ${formatUsd(cashFlowSummary.outUsd)}`,
                  filename: "kassa-chiqim-tafsiloti.xlsx",
                  headers: ["Sana / Vaqt", "Smena", "Turi", "UZS", "USD", "Izoh"],
                  rows: filteredMovements
                    .filter((m) => m.movement_type === "CASH_OUT" || m.movement_type === "REFUND_OUT")
                    .map((m) => [
                      formatDateTime(m.created_at),
                      `#${m.shift}`,
                      translateLabel(CASH_MOVEMENT_LABELS, m.movement_type),
                      Number(m.amount_uzs),
                      Number(m.amount_usd),
                      m.note || "—",
                    ]),
                })
              }
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">Jami chiqim</p>
              <p className="font-mono text-base font-bold text-red-700">{formatUzs(cashFlowSummary.outUzs)}</p>
              <p className="font-mono text-xs text-red-700">{formatUsd(cashFlowSummary.outUsd)}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">Tafsilot uchun bosing</p>
            </button>
            <button
              type="button"
              onClick={() =>
                setCardDetail({
                  title: "Sof pul oqimi tafsiloti",
                  subtitle: `Kirim − Chiqim = ${formatUzs(cashFlowSummary.netUzs)} / ${formatUsd(cashFlowSummary.netUsd)}`,
                  filename: "sof-pul-oqimi.xlsx",
                  headers: ["Sana / Vaqt", "Smena", "Turi", "UZS (+/-)", "USD (+/-)", "Izoh"],
                  rows: filteredMovements.map((m) => {
                    const sign = m.movement_type === "CASH_OUT" || m.movement_type === "REFUND_OUT" ? -1 : 1;
                    return [
                      formatDateTime(m.created_at),
                      `#${m.shift}`,
                      translateLabel(CASH_MOVEMENT_LABELS, m.movement_type),
                      sign * Number(m.amount_uzs),
                      sign * Number(m.amount_usd),
                      m.note || "—",
                    ];
                  }),
                })
              }
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">Sof pul oqimi</p>
              <p className="font-mono text-base font-bold text-[#1E40AF]">{formatUzs(cashFlowSummary.netUzs)}</p>
              <p className="font-mono text-xs text-[#1E40AF]">{formatUsd(cashFlowSummary.netUsd)}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">Tafsilot uchun bosing</p>
            </button>
          </div>
          <DataGrid<CashMovement>
            rows={filteredMovements}
            getRowKey={(m) => m.id}
            emptyText="Tanlangan davrda kassa harakatlari yo'q"
            columns={[
              { key: "date", header: "Sana / Vaqt", render: (m) => formatDateTime(m.created_at) },
              { key: "shift", header: "Smena", render: (m) => `#${m.shift}` },
              { key: "type", header: "Turi", render: (m) => translateLabel(CASH_MOVEMENT_LABELS, m.movement_type) },
              { key: "uzs", header: "UZS", align: "right", render: (m) => formatUzs(m.amount_uzs) },
              { key: "usd", header: "USD", align: "right", render: (m) => formatUsd(m.amount_usd) },
              { key: "note", header: "Izoh", render: (m) => m.note || "—" },
            ]}
          />
        </div>
      )}

      {activeReport === "reconciliation" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={openCashBalanceDetail}
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">
                Kassa qoldig&apos;i (
                {cashRegisterSummary.openCount > 0
                  ? `${cashRegisterSummary.openCount} ta ochiq smena`
                  : "yopilgan"}
                )
              </p>
              <p className="font-mono text-base font-bold text-[#1E40AF]">
                {formatUzs(cashRegisterSummary.availUzs)}
              </p>
              <p className="font-mono text-xs text-slate-600">{formatUsd(cashRegisterSummary.availUsd)}</p>
              <p className="mt-0.5 text-[10px] text-slate-400">Qayerdan kelganini ko&apos;rish uchun bosing</p>
            </button>
            <button
              type="button"
              onClick={() =>
                setCardDetail({
                  title: "Davr bo'yicha kassa kirim / chiqim",
                  subtitle: `Kirim: ${formatUzs(cashFlowSummary.inUzs)} • Chiqim: ${formatUzs(cashFlowSummary.outUzs)}`,
                  filename: "davr-kassa-harakatlari.xlsx",
                  headers: ["Sana / Vaqt", "Smena", "Turi", "UZS (+/-)", "USD (+/-)", "Izoh"],
                  rows: filteredMovements.map((m) => {
                    const sign = m.movement_type === "CASH_OUT" || m.movement_type === "REFUND_OUT" ? -1 : 1;
                    return [
                      formatDateTime(m.created_at),
                      `#${m.shift}`,
                      translateLabel(CASH_MOVEMENT_LABELS, m.movement_type),
                      sign * Number(m.amount_uzs),
                      sign * Number(m.amount_usd),
                      m.note || "—",
                    ];
                  }),
                })
              }
              className="rounded border border-slate-300 bg-white p-3 text-left transition-all hover:border-[#1E40AF] hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            >
              <p className="text-[11px] text-slate-600">Davr bo&apos;yicha kassa kirim / chiqim (UZS)</p>
              <p className="font-mono text-sm font-semibold text-emerald-700">
                + {formatUzs(cashFlowSummary.inUzs)}
              </p>
              <p className="font-mono text-sm font-semibold text-red-700">
                − {formatUzs(cashFlowSummary.outUzs)}
              </p>
              <p className="mt-0.5 text-[10px] text-slate-400">Tafsilot uchun bosing</p>
            </button>
            <div className="rounded border border-slate-300 bg-white p-3">
              <p className="text-[11px] text-slate-600">Tanlangan kontragent joriy qarzi</p>
              {selectedParty ? (
                <>
                  <p className="font-mono text-base font-bold text-slate-900">
                    {formatUzs(selectedParty.debt_uzs)}
                  </p>
                  {"debt_usd" in selectedParty && (
                    <p className="font-mono text-xs text-slate-600">{formatUsd(selectedParty.debt_usd)}</p>
                  )}
                </>
              ) : (
                <p className="mt-1 text-xs text-slate-500">Kontragent tanlanmagan</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded border border-slate-300 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setPartyType("customer");
                    setPartyId("");
                  }}
                  className={`rounded px-2.5 py-1 font-medium ${
                    partyType === "customer" ? "bg-[#1E40AF] text-white" : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Mijoz
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPartyType("supplier");
                    setPartyId("");
                  }}
                  className={`rounded px-2.5 py-1 font-medium ${
                    partyType === "supplier" ? "bg-[#1E40AF] text-white" : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Ta&apos;minotchi
                </button>
              </div>

              <select
                aria-label="Kontragentni tanlash"
                value={partyId}
                onChange={(e) => setPartyId(e.target.value ? Number(e.target.value) : "")}
                className="min-w-[240px] rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="">
                  {partyType === "customer" ? "— Mijozni tanlang —" : "— Ta'minotchini tanlang —"}
                </option>
                {(partyType === "customer" ? customers : suppliers).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.phone || "tel yo'q"})
                  </option>
                ))}
              </select>
            </div>

            {selectedParty && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const headers = [
                      "Sana",
                      "Hujjat №",
                      "Amal",
                      "Debet (UZS)",
                      "Kredit (UZS)",
                      "Debet (USD)",
                      "Kredit (USD)",
                      "Izoh",
                    ];
                    const rows = filteredPartyHistory.map((h) => {
                      const c = classifyReconciliationRow(h, partyType);
                      return [
                        formatDateTime(h.date),
                        h.doc_number,
                        translateLabel(HISTORY_KIND_LABELS, h.kind),
                        c.debetUzs,
                        c.kreditUzs,
                        c.debetUsd,
                        c.kreditUsd,
                        h.note || "",
                      ];
                    });
                    downloadXlsx(`akt-sverka-${selectedParty.full_name}.xlsx`, headers, rows);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" /> XLSX
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" /> Chop etish
                </button>
              </div>
            )}
          </div>

          {selectedParty && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded border border-slate-300 bg-white p-2.5">
                <p className="text-[11px] text-slate-600">Jami Debet (UZS)</p>
                <p className="font-mono text-sm font-bold text-slate-900">
                  {formatUzs(reconciliationSummary.debetUzs)}
                </p>
              </div>
              <div className="rounded border border-slate-300 bg-white p-2.5">
                <p className="text-[11px] text-slate-600">Jami Kredit (UZS)</p>
                <p className="font-mono text-sm font-bold text-slate-900">
                  {formatUzs(reconciliationSummary.kreditUzs)}
                </p>
              </div>
              <div className="rounded border border-slate-300 bg-white p-2.5">
                <p className="text-[11px] text-slate-600">Jami Debet (USD)</p>
                <p className="font-mono text-sm font-bold text-slate-900">
                  {formatUsd(reconciliationSummary.debetUsd)}
                </p>
              </div>
              <div className="rounded border border-slate-300 bg-white p-2.5">
                <p className="text-[11px] text-slate-600">Jami Kredit (USD)</p>
                <p className="font-mono text-sm font-bold text-slate-900">
                  {formatUsd(reconciliationSummary.kreditUsd)}
                </p>
              </div>
            </div>
          )}

          {partyId === "" ? (
            <div className="rounded border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              Akt-sverka ko&apos;rish uchun yuqoridan mijoz yoki ta&apos;minotchini tanlang.
            </div>
          ) : isPartyLoading ? (
            <div className="rounded border border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
              Yuklanmoqda...
            </div>
          ) : (
            <DataGrid<CounterpartyHistoryItem>
              rows={filteredPartyHistory}
              getRowKey={(h) => h.id}
              emptyText="Tanlangan davrda kontragent bo'yicha harakatlar yo'q"
              columns={[
                { key: "date", header: "Sana / Vaqt", render: (h) => formatDateTime(h.date) },
                { key: "doc", header: "Hujjat №", render: (h) => h.doc_number },
                {
                  key: "kind",
                  header: "Amal",
                  render: (h) => translateLabel(HISTORY_KIND_LABELS, h.kind),
                },
                {
                  key: "debet",
                  header: "Debet",
                  align: "right",
                  render: (h) => {
                    const c = classifyReconciliationRow(h, partyType);
                    if (c.debetUzs === 0 && c.debetUsd === 0) return "—";
                    return c.debetUsd > 0
                      ? `${formatUzs(c.debetUzs)} / ${formatUsd(c.debetUsd)}`
                      : formatUzs(c.debetUzs);
                  },
                },
                {
                  key: "kredit",
                  header: "Kredit",
                  align: "right",
                  render: (h) => {
                    const c = classifyReconciliationRow(h, partyType);
                    if (c.kreditUzs === 0 && c.kreditUsd === 0) return "—";
                    return c.kreditUsd > 0
                      ? `${formatUzs(c.kreditUzs)} / ${formatUsd(c.kreditUsd)}`
                      : formatUzs(c.kreditUzs);
                  },
                },
                { key: "note", header: "Izoh", render: (h) => h.note || "—" },
              ]}
            />
          )}
        </div>
      )}

      <CardDetailModal detail={cardDetail} onClose={() => setCardDetail(null)} />
    </div>
  );
};

export default ReportsPage;

