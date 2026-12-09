import React, { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Download, Loader2, PackagePlus, XCircle } from "lucide-react";
import { productsApi } from "../../api/endpoints";
import { Modal } from "../../components/ui/Modal";
import { toast } from "../../store/useToastStore";
import type { Product } from "../../types";
import { formatUsd, formatUzs } from "../../utils/format";
import {
  downloadImportIssuesXlsx,
  type InitialBalanceParseResult,
} from "./initialBalanceImport";

export interface AppliedInitialBalanceItem {
  productId: number;
  quantity: number;
  priceUsd: string;
  sellingPriceUsd: string;
  serialsText: string;
}

export type InitialBalanceApplyMode = "replace" | "merge";

interface InitialBalanceImportModalProps {
  fileName: string;
  result: InitialBalanceParseResult;
  existingFilledCount: number;
  shopRate: number;
  onClose: () => void;
  onApply: (
    items: AppliedInitialBalanceItem[],
    mode: InitialBalanceApplyMode,
    createdProductsCount: number
  ) => void;
}

type PreviewTab = "matched" | "missing" | "errors";

export const InitialBalanceImportModal: React.FC<InitialBalanceImportModalProps> = ({
  fileName,
  result,
  existingFilledCount,
  shopRate,
  onClose,
  onApply,
}) => {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<PreviewTab>(() => {
    if (result.matched.length > 0) return "matched";
    if (result.missing.length > 0) return "missing";
    return "errors";
  });
  const [mode, setMode] = useState<InitialBalanceApplyMode>(
    existingFilledCount > 0 ? "merge" : "replace"
  );
  const [createMissing, setCreateMissing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const summary = useMemo(() => {
    let types = result.matched.length;
    let units = 0;
    let costUsd = 0;
    let sellUsd = 0;

    for (const m of result.matched) {
      units += m.quantity;
      costUsd += m.quantity * Number(m.priceUsd || 0);
      sellUsd += m.quantity * Number(m.sellingPriceUsd || 0);
    }

    if (createMissing) {
      types += result.missing.length;
      for (const m of result.missing) {
        units += m.quantity;
        costUsd += m.quantity * Number(m.priceUsd || 0);
        sellUsd += m.quantity * Number(m.sellingPriceUsd || 0);
      }
    }

    return { types, units, costUsd, sellUsd };
  }, [result, createMissing]);

  const canApply = result.matched.length > 0 || (createMissing && result.missing.length > 0);

  const handleConfirmApply = async () => {
    if (!canApply || submitting) return;
    setSubmitting(true);
    try {
      const applied: AppliedInitialBalanceItem[] = result.matched.map((m) => ({
        productId: m.product.id,
        quantity: m.quantity,
        priceUsd: m.priceUsd,
        sellingPriceUsd: m.sellingPriceUsd,
        serialsText: m.serialNumbers.join(", "),
      }));

      let createdProductsCount = 0;

      if (createMissing && result.missing.length > 0) {
        const stampTail = String(Date.now()).slice(-6);
        const prepared = result.missing.map((m, idx) => {
          const seq = String(idx + 1).padStart(4, "0");
          const sku = m.sku || `ART-${stampTail}-${seq}`;
          const barcode = m.barcode || `478${stampTail}${seq}`;
          return {
            source: m,
            payload: {
              name: m.name,
              sku,
              barcode,
              category_name: m.categoryName || "Umumiy",
              cost_price_usd: m.priceUsd || "0.00",
              selling_price_usd: m.sellingPriceUsd || "0.00",
              fixed_price_uzs: null,
              warranty_months: 12,
              has_serial_number: m.serialNumbers.length > 0,
            },
          };
        });

        setProgress({ done: 0, total: prepared.length });
        const CHUNK_SIZE = 200;
        for (let start = 0; start < prepared.length; start += CHUNK_SIZE) {
          const chunk = prepared.slice(start, start + CHUNK_SIZE);
          const res = await productsApi.bulkImportProducts(chunk.map((c) => c.payload));
          createdProductsCount += res.created;
          setProgress({
            done: Math.min(start + chunk.length, prepared.length),
            total: prepared.length,
          });
        }

        await queryClient.invalidateQueries({ queryKey: ["categories"] });
        const freshProducts: Product[] = await queryClient.fetchQuery({
          queryKey: ["products", ""],
          queryFn: () => productsApi.list(""),
        });

        const freshBySku = new Map(freshProducts.map((p) => [p.sku.toLowerCase(), p]));
        const freshByBarcode = new Map(
          freshProducts.filter((p) => p.barcode).map((p) => [p.barcode.toLowerCase(), p])
        );

        for (const item of prepared) {
          const createdProd =
            freshByBarcode.get(item.payload.barcode.toLowerCase()) ??
            freshBySku.get(item.payload.sku.toLowerCase());
          if (createdProd) {
            applied.push({
              productId: createdProd.id,
              quantity: item.source.quantity,
              priceUsd: item.source.priceUsd,
              sellingPriceUsd: item.source.sellingPriceUsd,
              serialsText: item.source.serialNumbers.join(", "),
            });
          }
        }
      }

      if (applied.length === 0) {
        toast.error("Jadvalga qo'llash uchun yaroqli tovar topilmadi");
        return;
      }

      onApply(applied, mode, createdProductsCount);
    } catch {
      toast.error("Katalogga yangi tovarlarni qo'shishda xatolik yuz berdi");
    } finally {
      setSubmitting(false);
      setProgress(null);
    }
  };

  return (
    <Modal
      onClose={submitting ? () => undefined : onClose}
      title={`Excel importini tekshirish — ${fileName}`}
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded border border-emerald-200 bg-emerald-50/70 p-2.5">
            <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" /> Topildi
            </div>
            <p className="mt-0.5 font-mono text-sm font-bold text-emerald-950">
              {result.matched.length} xil
            </p>
            <p className="text-[11px] text-emerald-700">
              {result.skippedZeroCount > 0
                ? `${result.skippedZeroCount} ta bo'sh/0 o'tkazildi`
                : `Jami ${result.totalDataRows} qator o'qildi`}
            </p>
          </div>
          <div className="rounded border border-amber-200 bg-amber-50/70 p-2.5">
            <div className="flex items-center gap-1 text-[11px] font-medium text-amber-800">
              <PackagePlus className="h-3.5 w-3.5" /> Katalogda yo&apos;q
            </div>
            <p className="mt-0.5 font-mono text-sm font-bold text-amber-950">
              {result.missing.length} ta
            </p>
            <p className="text-[11px] text-amber-700">
              {createMissing ? "Avtomatik yaratiladi" : "O'tkazib yuboriladi"}
            </p>
          </div>
          <div className="rounded border border-red-200 bg-red-50/70 p-2.5">
            <div className="flex items-center gap-1 text-[11px] font-medium text-red-800">
              <XCircle className="h-3.5 w-3.5" /> Xatoliklar
            </div>
            <p className="mt-0.5 font-mono text-sm font-bold text-red-950">
              {result.errors.length} ta
            </p>
            <p className="text-[11px] text-red-700">Jadvalga kiritilmaydi</p>
          </div>
          <div className="rounded border border-blue-200 bg-blue-50/70 p-2.5">
            <div className="text-[11px] font-medium text-slate-600">Yuklanadigan jami</div>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#1E40AF]">
              {summary.types} xil / {summary.units} dona
            </p>
            <p className="font-mono text-[11px] text-slate-700">
              Tannarx: {formatUsd(summary.costUsd)}
              {shopRate > 0 ? ` (${formatUzs(summary.costUsd * shopRate)})` : ""}
            </p>
          </div>
        </div>

        {result.warnings.length > 0 && (
          <div className="rounded border border-amber-300 bg-amber-50 p-2.5 text-amber-950">
            <div className="mb-1 flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              Ogohlantirishlar ({result.warnings.length})
            </div>
            <ul className="max-h-24 list-disc space-y-0.5 overflow-y-auto pl-5 text-[11px]">
              {result.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("matched")}
              className={`rounded px-2.5 py-1 font-semibold ${
                tab === "matched"
                  ? "bg-[#1E40AF] text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Topilganlar ({result.matched.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("missing")}
              className={`rounded px-2.5 py-1 font-semibold ${
                tab === "missing"
                  ? "bg-amber-600 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Katalogda yo&apos;q ({result.missing.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("errors")}
              className={`rounded px-2.5 py-1 font-semibold ${
                tab === "errors"
                  ? "bg-red-600 text-white"
                  : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              Xatoliklar ({result.errors.length})
            </button>
          </div>

          {(result.errors.length > 0 || result.missing.length > 0) && (
            <button
              type="button"
              onClick={() => downloadImportIssuesXlsx(result.errors, result.missing)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Xato/topilmaganlarni XLSX yuklab olish
            </button>
          )}
        </div>

        <div className="max-h-72 overflow-auto rounded border border-slate-200">
          {tab === "matched" && (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                <tr>
                  <th className="border-b px-2 py-1.5">Qator</th>
                  <th className="border-b px-2 py-1.5">Tovar / SKU</th>
                  <th className="border-b px-2 py-1.5 text-right">Soni</th>
                  <th className="border-b px-2 py-1.5 text-right">Tannarx ($)</th>
                  <th className="border-b px-2 py-1.5 text-right">Sotuv ($)</th>
                  <th className="border-b px-2 py-1.5 text-right">Summasi ($)</th>
                  <th className="border-b px-2 py-1.5">S/N</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {result.matched.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      Katalogdagi mavjud tovarlarga mos kelgan qator topilmadi.
                    </td>
                  </tr>
                ) : (
                  result.matched.map((item) => (
                    <tr key={item.product.id} className="hover:bg-slate-50">
                      <td className="px-2 py-1.5 font-mono text-slate-500">
                        {item.rowNumbers.join(", ")}
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="font-semibold text-slate-900">{item.product.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {item.product.sku}
                          {item.product.barcode && item.product.barcode !== item.product.sku
                            ? ` · ${item.product.barcode}`
                            : ""}
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold">
                        {item.quantity}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono">
                        {formatUsd(item.priceUsd)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#1E40AF]">
                        {formatUsd(item.sellingPriceUsd)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold">
                        {formatUsd(item.quantity * Number(item.priceUsd || 0))}
                      </td>
                      <td className="px-2 py-1.5 font-mono text-[11px] text-slate-600">
                        {item.serialNumbers.length > 0 ? `${item.serialNumbers.length} ta` : "—"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "missing" && (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                <tr>
                  <th className="border-b px-2 py-1.5">Qator</th>
                  <th className="border-b px-2 py-1.5">Tovar nomi</th>
                  <th className="border-b px-2 py-1.5">SKU / Shtrix-kod</th>
                  <th className="border-b px-2 py-1.5">Kategoriya</th>
                  <th className="border-b px-2 py-1.5 text-right">Soni</th>
                  <th className="border-b px-2 py-1.5 text-right">Tannarx ($)</th>
                  <th className="border-b px-2 py-1.5 text-right">Sotuv ($)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {result.missing.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      Katalogda topilmagan tovarlar yo&apos;q.
                    </td>
                  </tr>
                ) : (
                  result.missing.map((m, idx) => (
                    <tr key={idx} className="hover:bg-amber-50/40">
                      <td className="px-2 py-1.5 font-mono text-slate-500">
                        {m.rowNumbers.join(", ")}
                      </td>
                      <td className="px-2 py-1.5 font-semibold text-slate-900">{m.name}</td>
                      <td className="px-2 py-1.5 font-mono text-[11px] text-slate-600">
                        {[m.sku, m.barcode].filter(Boolean).join(" · ") || "Avto-generatsiya"}
                      </td>
                      <td className="px-2 py-1.5 text-slate-600">{m.categoryName}</td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold">
                        {m.quantity}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono">{formatUsd(m.priceUsd)}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-[#1E40AF]">
                        {formatUsd(m.sellingPriceUsd)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "errors" && (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
                <tr>
                  <th className="w-20 border-b px-2 py-1.5">Qator №</th>
                  <th className="w-48 border-b px-2 py-1.5">Tovar / Kod</th>
                  <th className="border-b px-2 py-1.5">Xato sababi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {result.errors.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="p-6 text-center text-slate-500">
                      Xatoli qatorlar yo&apos;q.
                    </td>
                  </tr>
                ) : (
                  result.errors.map((err, idx) => (
                    <tr key={idx} className="bg-red-50/30">
                      <td className="px-2 py-1.5 font-mono font-semibold text-red-700">
                        #{err.rowNumber}
                      </td>
                      <td className="px-2 py-1.5 font-mono text-slate-700">{err.identifier}</td>
                      <td className="px-2 py-1.5 text-red-700">{err.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="space-y-2 rounded border border-slate-200 bg-slate-50 p-2.5">
          {result.missing.length > 0 && (
            <label className="flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={createMissing}
                disabled={submitting}
                onChange={(e) => setCreateMissing(e.target.checked)}
              />
              <span>
                Katalogda yo&apos;q {result.missing.length} ta tovarni avtomatik katalogga
                qo&apos;shib, qoldiq jadvaliga kiritish
              </span>
            </label>
          )}

          {existingFilledCount > 0 && (
            <div className="flex flex-wrap items-center gap-4 text-slate-700">
              <span className="font-semibold">
                Jadvalda avval kiritilgan {existingFilledCount} ta tovar bor:
              </span>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="ib-import-mode"
                  checked={mode === "merge"}
                  disabled={submitting}
                  onChange={() => setMode("merge")}
                />
                <span>Qo&apos;shish (birlashtirish)</span>
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name="ib-import-mode"
                  checked={mode === "replace"}
                  disabled={submitting}
                  onChange={() => setMode("replace")}
                />
                <span>Almashtirish (oldingilarni tozalash)</span>
              </label>
            </div>
          )}
        </div>

        {progress && (
          <div
            role="status"
            aria-live="polite"
            className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-blue-900"
          >
            <div className="flex items-center justify-between font-semibold">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1E40AF]" />
                Yangi tovarlar katalogga qo&apos;shilmoqda: {progress.done} / {progress.total}
              </span>
              <span className="font-mono">
                {Math.round((progress.done / Math.max(1, progress.total)) * 100)}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-blue-200">
              <div
                className="h-full bg-[#1E40AF] transition-all"
                style={{
                  width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50 disabled:opacity-60"
          >
            Bekor
          </button>
          <button
            type="button"
            disabled={!canApply || submitting}
            onClick={handleConfirmApply}
            className="inline-flex items-center gap-1.5 rounded bg-[#1E40AF] px-4 py-1.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Jadvalga qo&apos;llash ({summary.types} xil / {summary.units} dona)
          </button>
        </div>
      </div>
    </Modal>
  );
};
