export type UserRole = "ADMIN" | "WAREHOUSE" | "CASHIER";

export interface User {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  role: UserRole;
  allowed_tabs?: TabKey[];
  is_active: boolean;
  is_superuser?: boolean;
}

export interface CurrencyRate {
  id: number;
  date: string;
  cbu_rate: string;
  shop_rate: string;
  source: "API" | "MANUAL";
  created_by_username?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Category {
  id: number;
  name: string;
  parent: number | null;
}

export interface Product {
  id: number;
  name: string;
  sku: string;
  barcode: string;
  category: number;
  category_name: string;
  has_serial_number: boolean;
  warranty_months: number;
  selling_price_usd: string;
  fixed_price_uzs: string | null;
  price_uzs: number | string | null;
  cost_price_usd?: string;
  image_url?: string;
  is_active: boolean;
}

export interface Warehouse {
  id: number;
  name: string;
  is_default: boolean;
}

export interface StockBalance {
  id: number;
  warehouse: number;
  warehouse_name: string;
  product: number;
  product_sku: string;
  product_barcode: string;
  product_name: string;
  quantity: number;
}

export type WarehouseDocType =
  | "INITIAL_BALANCE"
  | "RECEIPT"
  | "TRANSFER"
  | "INVENTORY"
  | "WRITE_OFF"
  | "SURPLUS";

export interface WarehouseDocumentItem {
  id?: number;
  product: number;
  product_sku?: string;
  product_name?: string;
  quantity: number;
  system_quantity?: number | null;
  price_usd: string;
  selling_price_usd?: string | null;
  serial_numbers: string[];
}

export interface WarehouseDocument {
  id: number;
  doc_number: string;
  doc_type: WarehouseDocType;
  status: "DRAFT" | "POSTED" | "CANCELLED";
  source_warehouse: number | null;
  target_warehouse: number | null;
  supplier?: number | null;
  supplier_name?: string | null;
  exchange_rate: string;
  total_amount_usd: string;
  created_by_username: string;
  posted_at: string | null;
  created_at: string;
  items: WarehouseDocumentItem[];
}

export interface Customer {
  id: number;
  full_name: string;
  phone: string;
  debt_uzs: string;
  debt_usd: string;
}

export type Supplier = Customer;

export interface CashShift {
  id: number;
  cashier: number;
  cashier_username: string;
  opened_at: string;
  closed_at: string | null;
  status: "OPEN" | "CLOSED";
  opening_cash_uzs: string;
  closing_cash_uzs: string | null;
}

export interface CashMovement {
  id: number;
  shift: number;
  sale: number | null;
  movement_type: "SALE_IN" | "DEBT_PAYMENT_IN" | "REFUND_OUT" | "CASH_IN" | "CASH_OUT";
  amount_uzs: string;
  amount_usd: string;
  note: string;
  created_by_username: string;
  created_at: string;
}

export interface Sale {
  id: number;
  receipt_number: string;
  warehouse: number;
  customer: number | null;
  customer_name: string | null;
  cashier_username: string;
  total_usd: string;
  total_uzs: string;
  discount_uzs: string;
  paid_cash_uzs: string;
  paid_cash_usd: string;
  paid_card_uzs: string;
  paid_transfer_uzs: string;
  debt_uzs: string;
  status: "COMPLETED" | "RETURNED";
  created_at: string;
  items?: Array<{
    id: number;
    product: number;
    product_name: string;
    product_sku: string;
    quantity: number;
    returned_quantity?: number;
    returnable_quantity?: number;
    price_usd: string;
    price_uzs: string;
    cost_usd?: string;
    serial_number_str: string | null;
  }>;
}

export type TabKey =
  | "dashboard"
  | "pos"
  | "products"
  | "warehouse"
  | "counterparties"
  | "currency"
  | "finance"
  | "reports"
  | "users"
  | "trash"
  | "settings";

export type TrashEntityType =
  | "product"
  | "category"
  | "warehouse_document"
  | "warehouse"
  | "customer"
  | "supplier"
  | "user";

export interface TrashItem {
  entity_type: TrashEntityType;
  entity_label: string;
  id: number;
  title: string;
  subtitle: string;
  deleted_at: string | null;
  deleted_by_name: string | null;
}

export interface AppSettings {
  appTitle: string;
  logoDataUrl: string;
  autoPrintReceipt: boolean;
  receiptWidthMm: "58" | "76" | "80";
  uiFontSize: "sm" | "md" | "lg" | "xl";
  theme: "light" | "dark" | "system";
  storeName: string;
  storeSubtitle: string;
  storePhone: string;
  storeAddress: string;
  sellerInfo: string;
  receiptFooter: string;
}

export interface ProductMovement {
  id: string;
  date: string;
  source: "WAREHOUSE" | "SALE";
  doc_type: string;
  doc_number: string;
  warehouse: string;
  counterparty: string;
  quantity_change: number;
  price_usd: string | null;
  price_uzs: string | null;
}

export interface CounterpartyHistoryItem {
  id: string;
  date: string;
  kind: string;
  status?: string;
  doc_number: string;
  amount_uzs?: string;
  amount_usd?: string;
  debt_uzs?: string;
  warehouse?: string;
  note: string;
}

export interface OpenTab {
  id: string;
  key: TabKey;
  title: string;
  closable: boolean;
}

