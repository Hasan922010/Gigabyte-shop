import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { salesApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import type { CardDetailData } from "../../components/ui/CardDetailModal";
import type { CashMovement, CounterpartyHistoryItem, Customer, Supplier } from "../../types";
import { formatDateTime, formatUsd, formatUzs } from "../../utils/format";
import { CASH_MOVEMENT_LABELS, HISTORY_KIND_LABELS, translateLabel } from "../../utils/labels";
import { downloadXlsx } from "../../utils/xlsx";

function classifyReconciliationRow(
  h: CounterpartyHistoryItem,
  partyType: "customer" | "supplier"
): { debetUzs: number; kreditUzs: number; debetUsd: number; kreditUsd: number } {
  const uzs = Number(h.amount_uzs || 0);
  const usd = Number(h.amount_usd || 0);
  if (partyType === "customer") {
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

interface ReconciliationReportProps {
  customers: Customer[];
  suppliers: Supplier[];
  dateFrom: string;
  dateTo: string;
  inDateRange: (iso: string, from: string, to: string) => boolean;
  cashRegisterSummary: { openCount: number; availUzs: number; availUsd: number };
  cashFlowSummary: { inUzs: number; outUzs: number };
  filteredMovements: CashMovement[];
  onOpenCashBalanceDetail: () => void;
  onSetCardDetail: (detail: CardDetailData) => void;
}

export const ReconciliationReport: React.FC<ReconciliationReportProps> = ({
  customers,
  suppliers,
  dateFrom,
  dateTo,
  inDateRange,
  cashRegisterSummary,
  cashFlowSummary,
  filteredMovements,
  onOpenCashBalanceDetail,
  onSetCardDetail,
}) => {
  const [partyType, setPartyType] = useState<"customer" | "supplier">("customer");
  const [partyId, setPartyId] = useState<number | "">("");

  const { data: partyHistory = [], isFetching: isPartyLoading } = useQuery({
    queryKey: ["reconciliation-history", partyType, partyId],
    queryFn: () =>
      partyType === "customer"
        ? salesApi.customerHistory(Number(partyId))
        : salesApi.supplierHistory(Number(partyId)),
    enabled: partyId !== "",
  });

  const selectedParty = useMemo(() => {
    if (partyId === "") return null;
    if (partyType === "customer") return customers.find((c) => c.id === Number(partyId)) ?? null;
    return suppliers.find((s) => s.id === Number(partyId)) ?? null;
  }, [partyType, partyId, customers, suppliers]);

  const filteredPartyHistory = useMemo(
    () => partyHistory.filter((h) => inDateRange(h.date, dateFrom, dateTo)),
    [partyHistory, dateFrom, dateTo, inDateRange]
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

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={onOpenCashBalanceDetail}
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
          <p className="mt-0.5 text-[10px] text-slate-600">Qayerdan kelganini ko&apos;rish uchun bosing</p>
        </button>
        <button
          type="button"
          onClick={() =>
            onSetCardDetail({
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
          <p className="mt-0.5 text-[10px] text-slate-600">Tafsilot uchun bosing</p>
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
            className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 sm:w-auto sm:min-w-[240px] md:rounded md:py-1.5"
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
  );
};
