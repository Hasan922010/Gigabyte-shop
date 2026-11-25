import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, DollarSign, Package, TrendingUp } from "lucide-react";
import { productsApi, salesApi, warehouseApi } from "../../api/endpoints";
import { CardDetailModal, type CardDetailData } from "../../components/ui/CardDetailModal";
import { QueryErrorBanner } from "../../components/ui/primitives";
import { useAppStore } from "../../store/useAppStore";
import { formatDateTime, formatUsd, formatUzs } from "../../utils/format";

type DashPeriod = "today" | "7d" | "30d" | "all";

export const DashboardPage: React.FC = () => {
  const shopRate = useAppStore((s) => s.shopRate);
  const activeWarehouseId = useAppStore((s) => s.activeWarehouseId);
  const openTab = useAppStore((s) => s.openTab);
  const [detail, setDetail] = useState<CardDetailData | null>(null);
  const [period, setPeriod] = useState<DashPeriod>("all");

  const {
    data: receipts = [],
    isLoading: receiptsLoading,
    isError: receiptsError,
    refetch: refetchReceipts,
  } = useQuery({
    queryKey: ["receipts"],
    queryFn: salesApi.receipts,
  });

  const { data: stock = [] } = useQuery({
    queryKey: ["stock", activeWarehouseId],
    queryFn: () => warehouseApi.stock(activeWarehouseId ?? undefined),
    enabled: Boolean(activeWarehouseId),
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: () => productsApi.list(),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["customers"],
    queryFn: () => salesApi.customers(),
  });

  const { data: shifts = [] } = useQuery({
    queryKey: ["shifts"],
    queryFn: salesApi.shifts,
  });

  const { data: cashMovements = [] } = useQuery({
    queryKey: ["cash-movements"],
    queryFn: () => salesApi.cashMovements(),
  });

  const filteredReceipts = useMemo(() => {
    if (period === "all") return receipts;
    const now = new Date();
    const start = new Date(now);
    if (period === "today") {
      start.setHours(0, 0, 0, 0);
    } else if (period === "7d") {
      start.setDate(start.getDate() - 6);
      start.setHours(0, 0, 0, 0);
    } else if (period === "30d") {
      start.setDate(start.getDate() - 29);
      start.setHours(0, 0, 0, 0);
    }
    return receipts.filter((r) => new Date(r.created_at) >= start);
  }, [receipts, period]);

  const completedSales = filteredReceipts.filter((r) => r.status === "COMPLETED");
  const totalSalesUzs = completedSales.reduce((acc, s) => acc + Number(s.total_uzs), 0);
  const totalDebtUzs = customers.reduce((acc, c) => acc + Number(c.debt_uzs), 0);
  const totalStockUnits = stock.reduce((acc, s) => acc + s.quantity, 0);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const totalStockCostUsd = useMemo(
    () =>
      stock.reduce(
        (acc, s) => acc + s.quantity * Number(productMap.get(s.product)?.cost_price_usd || 0),
        0
      ),
    [stock, productMap]
  );
  const totalStockSellUsd = useMemo(
    () =>
      stock.reduce(
        (acc, s) => acc + s.quantity * Number(productMap.get(s.product)?.selling_price_usd || 0),
        0
      ),
    [stock, productMap]
  );
  const openShifts = shifts.filter((s) => s.status === "OPEN");
  const openShiftIds = useMemo(() => new Set(openShifts.map((s) => s.id)), [openShifts]);
  const openCashBalanceUzs = useMemo(() => {
    let total = openShifts.reduce((acc, s) => acc + Number(s.opening_cash_uzs || 0), 0);
    for (const m of cashMovements) {
      if (!openShiftIds.has(m.shift)) continue;
      const amt = Number(m.amount_uzs || 0);
      if (m.movement_type === "REFUND_OUT" || m.movement_type === "CASH_OUT") {
        total -= amt;
      } else {
        total += amt;
      }
    }
    return total;
  }, [openShifts, openShiftIds, cashMovements]);
  const recentSales = filteredReceipts.slice(0, 8);
  const lowStock = stock.filter((s) => s.quantity <= 3).slice(0, 8);

  return (
    <div className="space-y-4">
      {receiptsError && <QueryErrorBanner onRetry={() => refetchReceipts()} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-slate-900">Boshqaruv paneli</h2>
          <div className="flex items-center gap-1 rounded border border-slate-300 bg-white p-0.5 text-[11px]">
            {(
              [
                ["today", "Bugun"],
                ["7d", "7 kun"],
                ["30d", "30 kun"],
                ["all", "Barchasi"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPeriod(key)}
                className={`rounded px-2 py-0.5 font-semibold transition-colors ${
                  period === key ? "bg-[#1E40AF] text-white" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <button
          onClick={() => openTab("pos", "Savdo (POS)")}
          className="rounded bg-[#1E40AF] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-800"
        >
          + Tezkor Savdo (POS)
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() =>
            setDetail({
              title: "Joriy do'kon kursi tafsiloti",
              subtitle: "Tizimda belgilangan joriy sotuv kursi",
              filename: "dokon-kursi.xlsx",
              headers: ["Ko'rsatkich", "Qiymat"],
              rows: [["Joriy do'kon kursi ($1 = UZS)", shopRate || 0]],
            })
          }
          className="rounded-md border border-slate-300 border-t-2 border-t-[#1E40AF] bg-white p-3.5 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-600">
              Joriy do&apos;kon kursi
            </p>
            <DollarSign className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-1.5 font-mono text-lg font-bold text-slate-900">
            {shopRate ? formatUzs(shopRate) : "Belgilanmagan"}
          </p>
          <p className="mt-1 text-[10px] text-slate-500">Tafsilot uchun bosing</p>
        </button>

        <button
          type="button"
          onClick={() =>
            setDetail({
              title: "Savdolar (Oxirgi cheklar) tafsiloti",
              subtitle: `Jami ${completedSales.length} ta COMPLETED chek yig'indisi: ${formatUzs(totalSalesUzs)}`,
              filename: "savdolar-tafsiloti.xlsx",
              headers: ["Chek №", "Sana", "Mijoz", "Kassir", "Jami (UZS)"],
              rows: completedSales.map((s) => [
                s.receipt_number,
                formatDateTime(s.created_at),
                s.customer_name || "Umumiy mijoz",
                s.cashier_username,
                Number(s.total_uzs),
              ]),
            })
          }
          className="rounded-md border border-slate-300 border-t-2 border-t-[#1E40AF] bg-white p-3.5 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-600">
              Savdolar (Oxirgi cheklar)
            </p>
            <TrendingUp className="h-4 w-4 text-[#1E40AF]" />
          </div>
          <p className="mt-1.5 font-mono text-lg font-bold text-[#1E40AF]">
            {formatUzs(totalSalesUzs)}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">{completedSales.length} ta chek • Tafsilot</p>
        </button>

        <button
          type="button"
          onClick={() =>
            setDetail({
              title: "Ombordagi jami tovarlar tafsiloti",
              subtitle: `Jami: ${totalStockUnits} dona • Tannarx: ${formatUsd(totalStockCostUsd)} • Sotuv: ${formatUsd(totalStockSellUsd)}`,
              filename: "ombor-qoldiq-tafsiloti.xlsx",
              headers: ["Artikul", "Tovar", "Ombor", "Qoldiq (dona)", "Jami tannarx ($)", "Jami sotuv ($)"],
              rows: stock.map((s) => {
                const p = productMap.get(s.product);
                return [
                  s.product_sku,
                  s.product_name,
                  s.warehouse_name,
                  s.quantity,
                  Number((s.quantity * Number(p?.cost_price_usd || 0)).toFixed(2)),
                  Number((s.quantity * Number(p?.selling_price_usd || 0)).toFixed(2)),
                ];
              }),
            })
          }
          className="rounded-md border border-slate-300 border-t-2 border-t-emerald-600 bg-white p-3.5 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-600">
              Ombordagi jami tovarlar
            </p>
            <Package className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-1.5 font-mono text-lg font-bold text-slate-900">{totalStockUnits} dona</p>
          <p className="mt-0.5 font-mono text-xs text-slate-700">
            Tannarx: {formatUsd(totalStockCostUsd)} • Sotuv: {formatUsd(totalStockSellUsd)}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-500">Tafsilot uchun bosing</p>
        </button>

        <button
          type="button"
          onClick={() =>
            setDetail({
              title: "Mijozlar qarzdorligi (Nasiya) tafsiloti",
              subtitle: `Jami nasiya: ${formatUzs(totalDebtUzs)}`,
              filename: "mijozlar-nasiya-tafsiloti.xlsx",
              headers: ["Mijoz", "Telefon", "Qarz (UZS)"],
              rows: customers
                .filter((c) => Number(c.debt_uzs) > 0)
                .map((c) => [c.full_name, c.phone || "—", Number(c.debt_uzs)]),
            })
          }
          className="rounded-md border border-slate-300 border-t-2 border-t-red-600 bg-white p-3.5 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-600">
              Mijozlar qarzdorligi (Nasiya)
            </p>
            <AlertCircle className="h-4 w-4 text-red-600" />
          </div>
          <p className="mt-1.5 font-mono text-lg font-bold text-red-700">{formatUzs(totalDebtUzs)}</p>
          <p className="mt-1 text-[10px] text-slate-500">Tafsilot uchun bosing</p>
        </button>
      </div>

      {/* Operational Section: Recent Sales + Active Shift & Low Stock */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <section className="rounded-md border border-slate-300 bg-white p-3.5 shadow-xs">
          <div className="mb-2.5 flex items-center justify-between border-b border-slate-200 pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
              Oxirgi savdolar
            </h3>
            <button
              type="button"
              onClick={() => openTab("reports", "Hisobotlar")}
              className="text-[11px] font-semibold text-[#1E40AF] hover:underline"
            >
              Hisobotlar →
            </button>
          </div>
          {receiptsLoading ? (
            <p className="py-6 text-center text-xs text-slate-600">Yuklanmoqda...</p>
          ) : recentSales.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-600">Hali savdolar mavjud emas</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <tr>
                    <th scope="col" className="py-1.5 pr-2">Chek</th>
                    <th scope="col" className="py-1.5 pr-2">Mijoz</th>
                    <th scope="col" className="py-1.5 pr-2 text-right">Summa</th>
                    <th scope="col" className="py-1.5 text-right">Holat</th>
                  </tr>
                </thead>
                <tbody>
                  {recentSales.map((s) => (
                    <tr key={s.id} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-1.5 pr-2 font-mono text-[11px] text-slate-800">
                        <div>{s.receipt_number}</div>
                        <div className="text-[10px] text-slate-500">{formatDateTime(s.created_at)}</div>
                      </td>
                      <td className="py-1.5 pr-2 text-slate-700">
                        {s.customer_name || "Chakana mijoz"}
                      </td>
                      <td className="py-1.5 pr-2 text-right font-mono font-semibold text-slate-900">
                        {formatUzs(s.total_uzs)}
                      </td>
                      <td className="py-1.5 text-right">
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            s.status === "COMPLETED"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-red-50 text-red-700"
                          }`}
                        >
                          {s.status === "COMPLETED" ? "Yakunlangan" : "Qaytarilgan"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-md border border-slate-300 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div>
              <span className="font-semibold text-slate-800">Faol kassa smenasi: </span>
              {openShifts.length > 0 ? (
                <span className="font-semibold text-emerald-700">
                  {openShifts.length} ta ochiq ({openShifts.map((s) => s.cashier_username).join(", ")}) —{" "}
                  <span className="font-mono">{formatUzs(openCashBalanceUzs)}</span>
                </span>
              ) : (
                <span className="font-semibold text-[#1E40AF]">Ochiq smena yo&apos;q</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => openTab("finance", "Moliya")}
              className="text-[11px] font-semibold text-[#1E40AF] hover:underline"
            >
              Moliya →
            </button>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">
                Kam qolgan tovarlar (&le; 3 dona)
              </h3>
              <button
                type="button"
                onClick={() => openTab("warehouse", "Ombor")}
                className="text-[11px] font-semibold text-[#1E40AF] hover:underline"
              >
                Ombor →
              </button>
            </div>
            {lowStock.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-600">
                Barcha tovarlar zaxirasi yetarli
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {lowStock.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 py-1.5">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">{item.product_name}</p>
                      <p className="font-mono text-[10px] text-slate-500">{item.product_sku}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                        item.quantity === 0
                          ? "bg-red-50 text-red-700"
                          : "bg-slate-100 text-slate-800"
                      }`}
                    >
                      {item.quantity} dona
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <CardDetailModal detail={detail} onClose={() => setDetail(null)} />
    </div>
  );
};

