import React from "react";
import { useAppStore } from "../store/useAppStore";
import type { Sale } from "../types";
import { formatUzs } from "../utils/format";

interface ReceiptPrintProps {
  sale: Sale & {
    items?: Array<{
      id: number;
      product_name: string;
      product_sku: string;
      quantity: number;
      price_uzs: string;
      serial_number_str: string | null;
    }>;
  };
}

export const ReceiptPrint: React.FC<ReceiptPrintProps> = ({ sale }) => {
  const settings = useAppStore((s) => s.settings);
  const widthClass =
    settings.receiptWidthMm === "58"
      ? "print:w-[58mm]"
      : settings.receiptWidthMm === "80"
        ? "print:w-[80mm]"
        : "print:w-[76mm]";

  return (
    <div className={`hidden print:block ${widthClass} print:p-2 print:font-mono print:text-[11px] print:text-black`}>
      <div className="border-b border-dashed border-black pb-2 text-center">
        {settings.logoDataUrl && (
          <img src={settings.logoDataUrl} alt="Logo" className="mx-auto mb-1 max-h-12 object-contain" />
        )}
        <p className="text-sm font-bold">{settings.storeName || "GIGABAYTE"}</p>
        {settings.storeSubtitle && <p>{settings.storeSubtitle}</p>}
        {settings.storePhone && <p>Tel: {settings.storePhone}</p>}
        {settings.storeAddress && <p>{settings.storeAddress}</p>}
        <p>Chek: {sale.receipt_number}</p>
        <p>{new Date(sale.created_at).toLocaleString("uz-UZ")}</p>
        <p>Sotuvchi: {settings.sellerInfo || sale.cashier_username}</p>
        {sale.customer_name && <p>Mijoz: {sale.customer_name}</p>}
      </div>

      <div className="my-2 space-y-1 border-b border-dashed border-black pb-2">
        {(sale.items ?? []).map((item) => (
          <div key={item.id}>
            <div className="flex justify-between font-semibold">
              <span>{item.product_name}</span>
              <span>
                {item.quantity} × {formatUzs(item.price_uzs)}
              </span>
            </div>
            {item.serial_number_str && (
              <p className="text-[10px]">S/N: {item.serial_number_str}</p>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black pb-2">
        {Number(sale.discount_uzs) > 0 && (
          <div className="flex justify-between">
            <span>Chegirma:</span>
            <span>{formatUzs(sale.discount_uzs)}</span>
          </div>
        )}
        <div className="flex justify-between text-xs font-bold">
          <span>JAMI:</span>
          <span>{formatUzs(sale.total_uzs)}</span>
        </div>
        {Number(sale.paid_cash_uzs) > 0 && (
          <div className="flex justify-between">
            <span>Naqd (UZS):</span>
            <span>{formatUzs(sale.paid_cash_uzs)}</span>
          </div>
        )}
        {Number(sale.paid_card_uzs) > 0 && (
          <div className="flex justify-between">
            <span>Karta:</span>
            <span>{formatUzs(sale.paid_card_uzs)}</span>
          </div>
        )}
        {Number(sale.debt_uzs) > 0 && (
          <div className="flex justify-between font-bold">
            <span>Nasiya:</span>
            <span>{formatUzs(sale.debt_uzs)}</span>
          </div>
        )}
      </div>

      {settings.receiptFooter && (
        <p className="mt-2 text-center text-[10px]">{settings.receiptFooter}</p>
      )}
    </div>
  );
};

