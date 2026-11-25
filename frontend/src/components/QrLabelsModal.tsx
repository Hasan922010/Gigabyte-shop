import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import { Modal } from "./ui/Modal";
import type { Product } from "../types";
import { convertUsdToUzs, formatUsd, formatUzs } from "../utils/format";

interface QrLabelsModalProps {
  products: Product[];
  shopRate: number;
  onClose: () => void;
}

const PAGE_SIZE = 40;
const CHUNK_SIZE = 40;

export const QrLabelsModal: React.FC<QrLabelsModalProps> = ({ products, shopRate, onClose }) => {
  const [qrMap, setQrMap] = useState<Record<number, string>>({});
  const [copies, setCopies] = useState<number>(1);
  const [showPrice, setShowPrice] = useState<boolean>(true);
  const [page, setPage] = useState<number>(1);
  const [printProgress, setPrintProgress] = useState<{ done: number; total: number } | null>(null);
  const [renderAllForPrint, setRenderAllForPrint] = useState<boolean>(false);

  const safeCopies = Math.max(1, Math.min(50, copies));
  const expanded = useMemo(
    () =>
      products.flatMap((p) =>
        Array.from({ length: safeCopies }, (_, idx) => ({ p, idx }))
      ),
    [products, safeCopies]
  );

  const totalPages = Math.max(1, Math.ceil(expanded.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleItems = useMemo(
    () => expanded.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [expanded, currentPage]
  );

  useEffect(() => {
    setPage(1);
    setRenderAllForPrint(false);
  }, [products, safeCopies]);

  // Generate QR codes only for the currently visible page so opening 500+ products is instant.
  useEffect(() => {
    let active = true;
    const missing = Array.from(
      new Map(visibleItems.map(({ p }) => [p.id, p])).values()
    ).filter((p) => !qrMap[p.id]);

    if (missing.length === 0) return;

    Promise.all(
      missing.map(async (p) => {
        const value = p.barcode || p.sku || String(p.id);
        const url = await QRCode.toDataURL(value, { width: 120, margin: 1 });
        return [p.id, url] as const;
      })
    ).then((entries) => {
      if (!active) return;
      setQrMap((prev) => {
        const next = { ...prev };
        for (const [id, url] of entries) next[id] = url;
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [visibleItems, qrMap]);

  const handlePrintAll = async () => {
    const missing = products.filter((p) => !qrMap[p.id]);
    if (missing.length > 0) {
      setPrintProgress({ done: 0, total: missing.length });
      const generated: Record<number, string> = {};
      for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
        const chunk = missing.slice(i, i + CHUNK_SIZE);
        const entries = await Promise.all(
          chunk.map(async (p) => {
            const value = p.barcode || p.sku || String(p.id);
            const url = await QRCode.toDataURL(value, { width: 120, margin: 1 });
            return [p.id, url] as const;
          })
        );
        for (const [id, url] of entries) generated[id] = url;
        setPrintProgress({ done: Math.min(i + chunk.length, missing.length), total: missing.length });
        await new Promise((r) => setTimeout(r, 0));
      }
      setQrMap((prev) => ({ ...prev, ...generated }));
      setPrintProgress(null);
    }

    setRenderAllForPrint(true);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
      });
    });
  };

  const renderCard = (p: Product, idx: number) => {
    const priceText = p.fixed_price_uzs
      ? formatUzs(p.fixed_price_uzs)
      : shopRate
        ? formatUzs(convertUsdToUzs(p.selling_price_usd, shopRate))
        : formatUsd(p.selling_price_usd);
    return (
      <div
        key={`${p.id}-${idx}`}
        className="flex flex-col items-center justify-between rounded border border-slate-300 bg-white p-2 text-center text-slate-900 break-inside-avoid"
      >
        <p className="line-clamp-2 w-full text-[11px] font-bold leading-tight">{p.name}</p>
        {qrMap[p.id] ? (
          <img src={qrMap[p.id]} alt={`QR ${p.sku}`} className="my-1 h-24 w-24 object-contain" />
        ) : (
          <div className="my-1 flex h-24 w-24 items-center justify-center bg-slate-100 text-[10px] text-slate-400">
            QR...
          </div>
        )}
        <div className="w-full font-mono text-[10px] text-slate-600">
          <div className="truncate">{p.barcode || p.sku}</div>
          {showPrice && (
            <div className="mt-0.5 text-xs font-extrabold text-[#1E40AF]">{priceText}</div>
          )}
        </div>
      </div>
    );
  };

  return (
    <Modal
      onClose={onClose}
      title={`QR-kod yorliqlari (${products.length} ta tovar)`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 print:hidden">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 font-medium text-slate-700">
              <span>Har bir tovardan nusxa:</span>
              <input
                type="number"
                min={1}
                max={50}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                className="w-16 rounded border border-slate-300 px-2 py-1 text-center font-mono"
              />
            </label>
            <label className="flex items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
              />
              <span>Narxni ko&apos;rsatish</span>
            </label>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50"
            >
              Yopish
            </button>
            <button
              type="button"
              disabled={Boolean(printProgress)}
              onClick={handlePrintAll}
              className="inline-flex items-center gap-1.5 rounded bg-[#1E40AF] px-3 py-1.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Printer className="h-3.5 w-3.5" />
              {printProgress
                ? `Tayyorlanmoqda (${printProgress.done}/${printProgress.total})...`
                : `Chop etish (${expanded.length})`}
            </button>
          </div>
        </div>

        {/* Screen preview (paginated, fast) */}
        <div className="grid max-h-[60vh] grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3 md:grid-cols-4 print:hidden">
          {visibleItems.map(({ p, idx }) => renderCard(p, idx))}
        </div>

        {/* Print-only full grid (mounted on demand when printing) */}
        {renderAllForPrint && (
          <div className="hidden grid-cols-4 gap-2 print:grid">
            {expanded.map(({ p, idx }) => renderCard(p, idx))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-xs text-slate-600 print:hidden">
            <span>
              Sahifa {currentPage} / {totalPages} (jami {expanded.length} ta yorliq)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
              >
                Oldingi
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded border border-slate-300 px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
              >
                Keyingi
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
