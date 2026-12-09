import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer } from "lucide-react";
import { productsApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import { Modal } from "../../components/ui/Modal";
import { NumericInput } from "../../components/ui/NumericInput";
import { toast } from "../../store/useToastStore";
import type { Product, ProductMovement } from "../../types";
import { convertUsdToUzs, formatDateTime, formatUsd, formatUzs } from "../../utils/format";
import { HISTORY_KIND_LABELS, translateLabel } from "../../utils/labels";

export const BulkMarkupModal: React.FC<{ products: Product[]; onClose: () => void }> = ({
  products,
  onClose,
}) => {
  const [markupPercent, setMarkupPercent] = useState("20");
  const queryClient = useQueryClient();

  const bulkMarkupMutation = useMutation({
    mutationFn: () =>
      productsApi.bulkPriceSet(
        products.map((p) => ({ product_id: p.id, markup_percent: markupPercent }))
      ),
    onSuccess: (res) => {
      onClose();
      toast.success(`${res.updated} ta tovar narxi +${markupPercent}% bilan yangilandi`);
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: () => toast.error("Narx belgilashda xatolik"),
  });

  return (
    <Modal title="Ommaviy narx belgilash (Ustama %)" onClose={onClose} maxWidthClass="max-w-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          bulkMarkupMutation.mutate();
        }}
        className="space-y-3 text-xs"
      >
        <p className="text-slate-600">
          Ro&apos;yxatdagi barcha <strong>{products.length}</strong> ta tovarning sotuv narxi
          tannarx ustiga foiz qo&apos;shib yangilanadi.
        </p>
        <div>
          <label htmlFor="bulk-markup-pct" className="mb-1 block font-medium">Ustama foizi (%)</label>
          <NumericInput
            id="bulk-markup-pct"
            required
            autoFocus
            value={markupPercent}
            onValueChange={setMarkupPercent}
            className="w-full rounded border border-slate-300 px-3 py-1.5 font-mono"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-300 px-3 py-1.5"
          >
            Bekor
          </button>
          <button
            type="submit"
            disabled={bulkMarkupMutation.isPending}
            className="rounded bg-[#1E40AF] px-4 py-1.5 font-semibold text-white hover:bg-blue-800"
          >
            Qo&apos;llash
          </button>
        </div>
      </form>
    </Modal>
  );
};

export const ProductHistoryModal: React.FC<{ product: Product; onClose: () => void }> = ({
  product,
  onClose,
}) => {
  const {
    data: productMovements = [],
    isLoading: movementsLoading,
    isError: movementsError,
  } = useQuery({
    queryKey: ["product-movements", product.id],
    queryFn: () => productsApi.movements(product.id),
  });

  return (
    <Modal
      onClose={onClose}
      title={`${product.name} — Tovar profili va harakati`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-3 text-xs">
        <div className="grid grid-cols-2 gap-2 rounded border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
          <div>
            <span className="text-slate-600">Artikul (SKU):</span>
            <p className="font-mono font-semibold text-slate-900">{product.sku}</p>
          </div>
          <div>
            <span className="text-slate-600">Shtrix-kod:</span>
            <p className="font-mono font-semibold text-slate-900">{product.barcode}</p>
          </div>
          <div>
            <span className="text-slate-600">Kategoriya:</span>
            <p className="font-semibold text-slate-900">{product.category_name}</p>
          </div>
          <div>
            <span className="text-slate-600">Sotuv narxi:</span>
            <p className="font-mono font-semibold text-[#1E40AF]">
              {formatUsd(product.selling_price_usd)}
            </p>
          </div>
        </div>
        {movementsError ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-red-700">
            Harakat tarixini yuklashda xatolik yuz berdi.
          </div>
        ) : (
          <DataGrid<ProductMovement>
            rows={productMovements}
            isLoading={movementsLoading}
            getRowKey={(m) => m.id}
            emptyText="Bu tovar bo'yicha harakatlar hali yo'q"
            columns={[
              { key: "date", header: "Sana", render: (m) => formatDateTime(m.date) },
              {
                key: "type",
                header: "Harakat",
                render: (m) => translateLabel(HISTORY_KIND_LABELS, m.doc_type),
              },
              { key: "num", header: "Hujjat №", render: (m) => m.doc_number },
              { key: "wh", header: "Ombor", render: (m) => m.warehouse },
              { key: "cp", header: "Kontragent", render: (m) => m.counterparty },
              {
                key: "qty",
                header: "Soni",
                align: "right",
                render: (m) => (
                  <span
                    className={
                      m.quantity_change >= 0
                        ? "font-semibold text-emerald-700"
                        : "font-semibold text-red-700"
                    }
                  >
                    {m.quantity_change > 0 ? `+${m.quantity_change}` : m.quantity_change}
                  </span>
                ),
              },
              {
                key: "price",
                header: "Narx",
                align: "right",
                render: (m) =>
                  m.price_uzs ? formatUzs(m.price_uzs) : m.price_usd ? formatUsd(m.price_usd) : "—",
              },
            ]}
          />
        )}
      </div>
    </Modal>
  );
};

export const PriceTagModal: React.FC<{
  product: Product;
  shopRate: number;
  onClose: () => void;
}> = ({ product, shopRate, onClose }) => (
  <Modal onClose={onClose} title="Tovar narx yorlig'i (Price Tag)" maxWidthClass="max-w-xs">
    <div className="space-y-3 text-center">
      <div className="rounded border-2 border-dashed border-slate-400 bg-white p-4 text-slate-900">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          {product.category_name}
        </p>
        <p className="mt-1 text-sm font-bold leading-snug">{product.name}</p>
        <p className="mt-2 font-mono text-lg font-extrabold text-[#1E40AF]">
          {product.fixed_price_uzs
            ? formatUzs(product.fixed_price_uzs)
            : shopRate
              ? formatUzs(convertUsdToUzs(product.selling_price_usd, shopRate))
              : formatUsd(product.selling_price_usd)}
        </p>
        <div className="mt-2 border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-700">
          <div>SKU: {product.sku}</div>
          {product.barcode && <div>|||||||| {product.barcode} ||||||||</div>}
        </div>
      </div>
      <div className="flex justify-end gap-2 print:hidden">
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50"
        >
          Yopish
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1 rounded bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
        >
          <Printer className="h-3.5 w-3.5" /> Chop etish
        </button>
      </div>
    </div>
  </Modal>
);
