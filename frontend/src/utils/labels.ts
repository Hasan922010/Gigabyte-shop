import type { CashMovement, CashShift, Sale, UserRole, WarehouseDocType, WarehouseDocument } from "../types";

export const DOC_TYPE_LABELS: Record<WarehouseDocType, string> = {
  INITIAL_BALANCE: "Boshlang'ich qoldiq",
  RECEIPT: "Tovar kirim",
  TRANSFER: "Ko'chirish",
  INVENTORY: "Inventarizatsiya",
  WRITE_OFF: "Hisobdan chiqarish",
  SURPLUS: "Ortiqcha kirim",
};

export const DOC_STATUS_LABELS: Record<WarehouseDocument["status"], string> = {
  DRAFT: "Qoralama",
  POSTED: "Tasdiqlangan",
  CANCELLED: "Bekor qilingan",
};

export const SALE_STATUS_LABELS: Record<Sale["status"], string> = {
  COMPLETED: "Yakunlangan",
  RETURNED: "Qaytarilgan",
};

export const SHIFT_STATUS_LABELS: Record<CashShift["status"], string> = {
  OPEN: "Ochiq",
  CLOSED: "Yopilgan",
};

export const CASH_MOVEMENT_LABELS: Record<CashMovement["movement_type"], string> = {
  SALE_IN: "Savdo kirimi",
  DEBT_PAYMENT_IN: "Nasiya to'lovi",
  REFUND_OUT: "Qaytarish chiqimi",
  CASH_IN: "Pul kirim",
  CASH_OUT: "Pul chiqim",
};

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Administrator",
  WAREHOUSE: "Omborchi",
  CASHIER: "Kassir",
};

export const HISTORY_KIND_LABELS: Record<string, string> = {
  ...DOC_TYPE_LABELS,
  ...SALE_STATUS_LABELS,
  COMPLETED: "Sotuv (Chek)",
  DEBT_ADDED: "Nasiya yozildi",
  DEBT_PAID: "Nasiya to'lovi",
  RETURN_CREDIT: "Qaytarish hisobi",
  DEBT_ADD: "Nasiya yozildi",
  PAYMENT: "Nasiya to'lovi",
  RETURN_OFFSET: "Qaytarish hisobi",
  SUPPLIER_PAY: "Ta'minotchiga to'lov",
  SUPPLIER_ACCRUE: "Ta'minotchi qarzi",
};

export function translateLabel<T extends string>(map: Record<T, string>, key: T | string): string {
  return (map as Record<string, string>)[key] ?? key;
}

