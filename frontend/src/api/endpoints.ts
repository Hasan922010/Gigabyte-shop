import { api } from "./client";
import type {
  CashMovement,
  CashShift,
  Category,
  CounterpartyHistoryItem,
  CurrencyRate,
  Customer,
  Product,
  ProductMovement,
  Sale,
  StockBalance,
  Supplier,
  TrashItem,
  User,
  Warehouse,
  WarehouseDocument,
} from "../types";

// shortcut: fetches all pages into memory; switch receipts/documents to server pagination past ~1,000 rows
async function fetchAll<T>(url: string, params: Record<string, unknown> = {}): Promise<T[]> {
  const results: T[] = [];
  let page = 1;
  while (true) {
    const { data } = await api.get<{ results: T[]; next: string | null }>(url, {
      params: { ...params, page, page_size: 200 },
    });
    results.push(...data.results);
    if (!data.next) break;
    page += 1;
  }
  return results;
}

export const authApi = {
  login: async (username: string, password: string) => {
    const { data } = await api.post<{ access: string; refresh: string; user: User }>(
      "/auth/login/",
      { username, password }
    );
    return data;
  },
  me: async () => {
    const { data } = await api.get<User>("/auth/me/");
    return data;
  },
  resetDatabase: async (password: string, include_catalog = false) => {
    const { data } = await api.post<{ detail: string; include_catalog: boolean }>(
      "/auth/reset-database/",
      { password, include_catalog }
    );
    return data;
  },
};

export const usersApi = {
  list: () => fetchAll<User>("/users/"),
  create: async (payload: Partial<User> & { password: string }) => {
    const { data } = await api.post<User>("/users/", payload);
    return data;
  },
  update: async (id: number, payload: Partial<User>) => {
    const { data } = await api.patch<User>(`/users/${id}/`, payload);
    return data;
  },
  remove: async (id: number) => {
    await api.delete(`/users/${id}/`);
  },
};

export const currencyApi = {
  getCurrent: async () => {
    const { data } = await api.get<CurrencyRate>("/currency/current/");
    return data;
  },
  getHistory: () => fetchAll<CurrencyRate>("/currency/history/"),
  setManual: async (shop_rate: string) => {
    const { data } = await api.post<CurrencyRate>("/currency/manual/", { shop_rate });
    return data;
  },
  syncCbu: async () => {
    const { data } = await api.post<CurrencyRate>("/currency/sync/");
    return data;
  },
};

export const productsApi = {
  list: (search = "") => fetchAll<Product>("/products/items/", search ? { search } : {}),
  byBarcode: async (barcode: string) => {
    const { data } = await api.get<Product>(`/products/items/by-barcode/${encodeURIComponent(barcode)}/`);
    return data;
  },
  categories: () => fetchAll<Category>("/products/categories/"),
  createCategory: async (payload: { name: string; parent?: number | null }) => {
    const { data } = await api.post<Category>("/products/categories/", payload);
    return data;
  },
  updateCategory: async (id: number, payload: { name: string; parent?: number | null }) => {
    const { data } = await api.patch<Category>(`/products/categories/${id}/`, payload);
    return data;
  },
  deleteCategory: async (id: number) => {
    await api.delete(`/products/categories/${id}/`);
  },
  createProduct: async (payload: Partial<Product>) => {
    const { data } = await api.post<Product>("/products/items/", payload);
    return data;
  },
  bulkImportProducts: async (
    items: Array<{
      name: string;
      sku?: string;
      barcode?: string;
      category_name?: string;
      cost_price_usd?: string;
      selling_price_usd?: string;
      fixed_price_uzs?: string | null;
      warranty_months?: number;
      has_serial_number?: boolean;
    }>
  ) => {
    const { data } = await api.post<{ created: number; failed: number }>(
      "/products/items/bulk-import/",
      { items }
    );
    return data;
  },
  updateProduct: async (id: number, payload: Partial<Product>) => {
    const { data } = await api.patch<Product>(`/products/items/${id}/`, payload);
    return data;
  },
  deleteProduct: async (id: number) => {
    await api.delete(`/products/items/${id}/`);
  },
  bulkPriceSet: async (
    items: Array<{ product_id: number; markup_percent?: string; selling_price_usd?: string }>
  ) => {
    const { data } = await api.post("/products/price-set/", { items });
    return data;
  },
  movements: async (productId: number) => {
    const { data } = await api.get<ProductMovement[]>(`/products/items/${productId}/movements/`);
    return data;
  },
};

export const warehouseApi = {
  warehouses: () => fetchAll<Warehouse>("/warehouse/warehouses/"),
  createWarehouse: async (payload: { name: string; is_default?: boolean }) => {
    const { data } = await api.post<Warehouse>("/warehouse/warehouses/", payload);
    return data;
  },
  updateWarehouse: async (id: number, payload: { name?: string; is_default?: boolean }) => {
    const { data } = await api.patch<Warehouse>(`/warehouse/warehouses/${id}/`, payload);
    return data;
  },
  deleteWarehouse: async (id: number) => {
    await api.delete(`/warehouse/warehouses/${id}/`);
  },
  stock: (warehouse?: number, search = "") =>
    fetchAll<StockBalance>("/warehouse/stock/", {
      ...(warehouse ? { warehouse } : {}),
      ...(search ? { search } : {}),
    }),
  documents: () => fetchAll<WarehouseDocument>("/warehouse/documents/"),
  createDocument: async (payload: Record<string, unknown>) => {
    const { data } = await api.post<WarehouseDocument>("/warehouse/documents/", payload);
    return data;
  },
  updateDocument: async (id: number, payload: Record<string, unknown>) => {
    const { data } = await api.put<WarehouseDocument>(`/warehouse/documents/${id}/`, payload);
    return data;
  },
  deleteDocument: async (id: number) => {
    await api.delete(`/warehouse/documents/${id}/`);
  },
  postDocument: async (id: number) => {
    const { data } = await api.post<WarehouseDocument>(`/warehouse/documents/${id}/post/`);
    return data;
  },
};

export const salesApi = {
  shifts: () => fetchAll<CashShift>("/sales/shifts/"),
  openShift: async (opening_cash_uzs: string) => {
    const { data } = await api.post<CashShift>("/sales/shifts/open/", { opening_cash_uzs });
    return data;
  },
  closeShift: async (id: number, closing_cash_uzs: string) => {
    const { data } = await api.post<CashShift>(`/sales/shifts/${id}/close/`, { closing_cash_uzs });
    return data;
  },
  customers: (search = "") => fetchAll<Customer>("/sales/customers/", search ? { search } : {}),
  createCustomer: async (payload: { full_name: string; phone: string }) => {
    const { data } = await api.post<Customer>("/sales/customers/", payload);
    return data;
  },
  updateCustomer: async (id: number, payload: { full_name?: string; phone?: string }) => {
    const { data } = await api.patch<Customer>(`/sales/customers/${id}/`, payload);
    return data;
  },
  deleteCustomer: async (id: number) => {
    await api.delete(`/sales/customers/${id}/`);
  },
  payDebt: async (
    customerId: number,
    amount_uzs: string,
    payment_method: "CASH" | "CARD" | "TRANSFER"
  ) => {
    const { data } = await api.post<Customer>(`/sales/customers/${customerId}/pay-debt/`, {
      amount_uzs,
      payment_method,
    });
    return data;
  },
  customerHistory: async (customerId: number) => {
    const { data } = await api.get<CounterpartyHistoryItem[]>(`/sales/customers/${customerId}/history/`);
    return data;
  },
  suppliers: (search = "") => fetchAll<Supplier>("/sales/suppliers/", search ? { search } : {}),
  createSupplier: async (payload: { full_name: string; phone: string }) => {
    const { data } = await api.post<Supplier>("/sales/suppliers/", payload);
    return data;
  },
  updateSupplier: async (id: number, payload: { full_name?: string; phone?: string }) => {
    const { data } = await api.patch<Supplier>(`/sales/suppliers/${id}/`, payload);
    return data;
  },
  deleteSupplier: async (id: number) => {
    await api.delete(`/sales/suppliers/${id}/`);
  },
  settleSupplier: async (
    supplierId: number,
    payload: { direction: "PAY" | "ACCRUE"; amount_uzs: string; amount_usd: string }
  ) => {
    const { data } = await api.post<Supplier>(`/sales/suppliers/${supplierId}/settle/`, payload);
    return data;
  },
  supplierHistory: async (supplierId: number) => {
    const { data } = await api.get<CounterpartyHistoryItem[]>(`/sales/suppliers/${supplierId}/history/`);
    return data;
  },
  receipts: () => fetchAll<Sale>("/sales/receipts/"),
  createSale: async (payload: Record<string, unknown>, idempotencyKey: string) => {
    const { data } = await api.post<Sale>("/sales/receipts/", payload, {
      headers: { "Idempotency-Key": idempotencyKey },
    });
    return data;
  },
  returnReceipt: async (
    id: number,
    items?: Array<{ sale_item_id: number; quantity: number }>
  ) => {
    const { data } = await api.post<Sale>(
      `/sales/receipts/${id}/return/`,
      items && items.length > 0 ? { items } : {}
    );
    return data;
  },
  cashMovements: () => fetchAll<CashMovement>("/sales/cash-movements/"),
  createCashMovement: async (payload: {
    movement_type: "CASH_IN" | "CASH_OUT";
    amount_uzs: string;
    amount_usd: string;
    note: string;
  }) => {
    const { data } = await api.post<CashMovement>("/sales/cash-movements/", payload);
    return data;
  },
};

export const trashApi = {
  list: async (params: { entity_type?: string; search?: string } = {}) => {
    const { data } = await api.get<TrashItem[]>("/trash/", { params });
    return data;
  },
  restore: async (entity_type: string, id: number) => {
    const { data } = await api.post<{ detail: string }>("/trash/restore/", { entity_type, id });
    return data;
  },
  permanentDelete: async (entity_type: string, id: number) => {
    const { data } = await api.post<{ detail: string }>("/trash/permanent-delete/", {
      entity_type,
      id,
    });
    return data;
  },
  empty: async () => {
    const { data } = await api.post<{
      deleted_count: number;
      skipped_count: number;
      detail: string;
    }>("/trash/empty/");
    return data;
  },
};
