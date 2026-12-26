import React, { useMemo } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import type { Product, WarehouseDocument } from "../../types";
import { formatUsd, formatUzs } from "../../utils/format";
import { DOC_STATUS_LABELS, DOC_TYPE_LABELS, translateLabel } from "../../utils/labels";

interface WarehouseDocDetailProps {
  doc: WarehouseDocument;
  productMap: Map<number, Product>;
  shopRate: number;
  onEdit?: () => void;
  onClose: () => void;
}

export const WarehouseDocDetail: React.FC<WarehouseDocDetailProps> = ({
  doc,
  productMap,
  shopRate,
  onEdit,
  onClose,
}) => {
  const detailSummary = useMemo(() => {
    let totalUnits = 0;
    let totalCostUsd = 0;
    let totalSellUsd = 0;
    for (const it of doc.items) {
      const p = productMap.get(it.product);
      totalUnits += it.quantity;
      totalCostUsd += it.quantity * Number(it.price_usd || 0);
      const sell =
        it.selling_price_usd != null
          ? Number(it.selling_price_usd)
          : Number(p?.selling_price_usd || 0);
      totalSellUsd += it.quantity * sell;
    }
    return { totalUnits, totalCostUsd, totalSellUsd };
  }, [doc, productMap]);

  return (
    <div className="rounded border border-slate-300 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <h3 className="text-sm font-bold text-slate-900">
          Hujjat {doc.doc_number} ({translateLabel(DOC_TYPE_LABELS, doc.doc_type)})
        </h3>
        <div className="flex items-center gap-2">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1 rounded bg-[#1E40AF] px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Pencil className="h-3.5 w-3.5" /> Tahrirlash
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Ro&apos;yxatga qaytish
          </button>
        </div>
      </div>
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2 rounded border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-4">
          <div>
            <span className="text-[11px] text-slate-500">Holati / Muallif</span>
            <p className="font-semibold text-slate-900">
              {translateLabel(DOC_STATUS_LABELS, doc.status)} · {doc.created_by_username}
            </p>
          </div>
          <div>
            <span className="text-[11px] text-slate-500">Jami miqdor</span>
            <p className="font-mono font-bold text-slate-900">
              {doc.items.length} xil / {detailSummary.totalUnits} dona
            </p>
          </div>
          <div>
            <span className="text-[11px] text-slate-500">Jami tannarx summasi</span>
            <p className="font-mono font-bold text-slate-900">
              {formatUsd(detailSummary.totalCostUsd)}
            </p>
            {shopRate > 0 && (
              <p className="font-mono text-[11px] text-slate-600">
                {formatUzs(detailSummary.totalCostUsd * shopRate)}
              </p>
            )}
          </div>
          <div>
            <span className="text-[11px] text-slate-500">Jami sotuv summasi</span>
            <p className="font-mono font-bold text-[#1E40AF]">
              {formatUsd(detailSummary.totalSellUsd)}
            </p>
            {shopRate > 0 && (
              <p className="font-mono text-[11px] text-slate-600">
                {formatUzs(detailSummary.totalSellUsd * shopRate)}
              </p>
            )}
          </div>
        </div>

        {/* Mobile Item Cards */}
        <div className="space-y-2 md:hidden">
          {doc.items.map((it, i) => {
            const p = productMap.get(it.product);
            const sell = it.selling_price_usd ?? p?.selling_price_usd ?? "0.00";
            return (
              <div key={it.id ?? i} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] font-bold text-slate-900">{it.product_name ?? it.product}</p>
                  <span className="shrink-0 font-mono text-xs font-bold text-[#1E40AF]">
                    {formatUsd(it.quantity * Number(it.price_usd || 0))}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-200/70 pt-2">
                  <div>
                    <p className="text-[10px] text-slate-600">Soni</p>
                    <p className="font-mono text-xs font-semibold text-slate-900">{it.quantity}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-600">Narx ($)</p>
                    <p className="font-mono text-xs font-semibold text-slate-800">{formatUsd(it.price_usd)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-600">Sotuv ($)</p>
                    <p className="font-mono text-xs font-semibold text-[#1E40AF]">{formatUsd(sell)}</p>
                  </div>
                </div>
                {it.serial_numbers && it.serial_numbers.length > 0 && (
                  <p className="mt-1.5 break-all font-mono text-[11px] text-slate-600">
                    S/N: {it.serial_numbers.join(", ")}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto rounded border border-slate-200 md:block">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-100">
              <tr>
                <th className="border-b px-2 py-1.5">Tovar</th>
                <th className="border-b px-2 py-1.5 text-right">Soni</th>
                <th className="border-b px-2 py-1.5 text-right">Narx ($)</th>
                <th className="border-b px-2 py-1.5 text-right">Sotuv ($)</th>
                <th className="border-b px-2 py-1.5 text-right">Summasi ($)</th>
                <th className="border-b px-2 py-1.5">S/N</th>
              </tr>
            </thead>
            <tbody>
              {doc.items.map((it, i) => {
                const p = productMap.get(it.product);
                const sell = it.selling_price_usd ?? p?.selling_price_usd ?? "0.00";
                return (
                  <tr key={it.id ?? i} className="border-b last:border-b-0">
                    <td className="px-2 py-1.5">{it.product_name ?? it.product}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{it.quantity}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{formatUsd(it.price_usd)}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-[#1E40AF]">
                      {formatUsd(sell)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold">
                      {formatUsd(it.quantity * Number(it.price_usd || 0))}
                    </td>
                    <td className="px-2 py-1.5 font-mono text-[11px]">
                      {it.serial_numbers?.length ? it.serial_numbers.join(", ") : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
