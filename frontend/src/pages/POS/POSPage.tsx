import React, { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Camera, Minus, Package, Plus, Printer, Receipt, RotateCcw, ShoppingCart, Trash2 } from "lucide-react";
import { productsApi, salesApi, warehouseApi } from "../../api/endpoints";
import { BarcodeScannerModal } from "../../components/BarcodeScannerModal";
import { QuickCounterpartyModal } from "../../components/QuickCreateModals";
import { ReceiptPrint } from "../../components/ReceiptPrint";
import { Modal } from "../../components/ui/Modal";
import { NumericInput } from "../../components/ui/NumericInput";
import { Badge, EmptyState, QueryErrorBanner } from "../../components/ui/primitives";
import { matches1cQuery, ReferenceSelect } from "../../components/ui/ReferenceSelect";
import { useAppStore } from "../../store/useAppStore";
import { toast } from "../../store/useToastStore";
import type { Product, Sale } from "../../types";
import { convertUsdToUzs, formatUsd, formatUzs } from "../../utils/format";
import { useHotkeys } from "../../utils/useHotkeys";
import { POSReceiptsPanel } from "./POSReceiptsPanel";

interface CartItem {
  product: Product;
  quantity: number;
  serialNumbers: string[];
  customPriceUzs?: string;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function extractSaleErrorMessage(err: unknown): string {
  const respData = (err as { response?: { data?: unknown } })?.response?.data;
  if (respData && typeof respData === "object") {
    const obj = respData as Record<string, unknown>;
    const nestedErr = obj.error as { message?: string } | undefined;
    if (nestedErr?.message) return String(nestedErr.message);
    if (typeof obj.detail === "string" && obj.detail) return obj.detail;
    for (const val of Object.values(obj)) {
      if (Array.isArray(val) && typeof val[0] === "string") return val[0];
      if (typeof val === "string" && val) return val;
    }
  }
  if (err instanceof Error && err.message) return err.message;
  return "Savdo yakunlanmadi";
}

export const POSPage: React.FC = () => {
  const activeWarehouseId = useAppStore((s) => s.activeWarehouseId);
  const shopRate = useAppStore((s) => s.shopRate);
  const isPosActive = useAppStore((s) => s.activeTabId === "pos");
  const queryClient = useQueryClient();

  const searchRef = useRef<HTMLInputElement>(null);
  const discountRef = useRef<HTMLInputElement>(null);
  const cartRef = useRef<HTMLDivElement>(null);

  const [posMode, setPosMode] = useState<"sale" | "receipts">("sale");
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<number | "all">("all");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [mobilePane, setMobilePane] = useState<"catalog" | "cart">("catalog");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountUzs, setDiscountUzs] = useState("0");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [pickerProduct, setPickerProduct] = useState<Product | null>(null);
  const [pickerQty, setPickerQty] = useState("1");
  const [pickerPriceUzs, setPickerPriceUzs] = useState("0");

  const [customerId, setCustomerId] = useState<string>("");
  const [quickCustomerOpen, setQuickCustomerOpen] = useState(false);
  const [cashUzs, setCashUzs] = useState("0");
  const [cashUsd, setCashUsd] = useState("0");
  const [cardUzs, setCardUzs] = useState("0");
  const [transferUzs, setTransferUzs] = useState("0");
  const [debtUzs, setDebtUzs] = useState("0");
  const [lastReceipt, setLastReceipt] = useState<Sale | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  const {
    data: products = [],
    isLoading: productsLoading,
    isError: productsError,
    refetch: refetchProducts,
  } = useQuery({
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

  const { data: receipts = [] } = useQuery({
    queryKey: ["receipts"],
    queryFn: salesApi.receipts,
  });

  const { data: stockList = [] } = useQuery({
    queryKey: ["stock", activeWarehouseId],
    queryFn: () => warehouseApi.stock(activeWarehouseId ?? undefined),
    enabled: Boolean(activeWarehouseId),
  });

  const stockByProductId = useMemo(() => {
    const map: Record<number, number> = {};
    for (const s of stockList) {
      map[s.product] = s.quantity;
    }
    return map;
  }, [stockList]);

  const categories = useMemo(() => {
    const seen = new Map<number, string>();
    for (const p of products) {
      if (!seen.has(p.category)) {
        seen.set(p.category, p.category_name);
      }
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== "all" && p.category !== selectedCategory) return false;
      if (inStockOnly && (stockByProductId[p.id] ?? 0) <= 0) return false;
      if (
        search.trim() &&
        !matches1cQuery(`${p.name} ${p.sku} ${p.barcode} ${p.category_name}`, search)
      ) {
        return false;
      }
      return true;
    });
  }, [products, selectedCategory, inStockOnly, stockByProductId, search]);

  const hasOpenShift = shifts.some((s) => s.status === "OPEN");

  const quickOpenShiftMutation = useMutation({
    mutationFn: () => salesApi.openShift("0"),
    onSuccess: () => {
      toast.success("Kassa smenasi ochildi");
      queryClient.invalidateQueries({ queryKey: ["shifts"] });
    },
    onError: () => toast.error("Smenani ochishda xatolik"),
  });

  const unitPriceUzs = (p: Product) =>
    p.fixed_price_uzs
      ? Number(p.fixed_price_uzs)
      : shopRate
        ? convertUsdToUzs(p.selling_price_usd, shopRate)
        : Number(p.price_uzs ?? 0);

  const effectiveItemPrice = (item: CartItem) =>
    item.customPriceUzs !== undefined ? Number(item.customPriceUzs || 0) : unitPriceUzs(item.product);

  const subtotalUzs = useMemo(
    () => cart.reduce((sum, item) => sum + effectiveItemPrice(item) * item.quantity, 0),
    [cart, shopRate]
  );
  const netTotalUzs = Math.max(0, subtotalUzs - Number(discountUzs || 0));
  const coveredUzs =
    Number(cashUzs || 0) +
    Number(cashUsd || 0) * (shopRate || 0) +
    Number(cardUzs || 0) +
    Number(transferUzs || 0) +
    Number(debtUzs || 0);
  const paymentDiffUzs = coveredUzs - netTotalUzs;

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [...prev, { product, quantity: 1, serialNumbers: [] }];
    });
  };

  const openProductPicker = (product: Product) => {
    const existing = cart.find((c) => c.product.id === product.id);
    const defaultPrice = Math.round(unitPriceUzs(product));
    setPickerProduct(product);
    setPickerQty(existing ? String(existing.quantity) : "1");
    setPickerPriceUzs(
      existing?.customPriceUzs !== undefined ? existing.customPriceUzs : String(defaultPrice)
    );
  };

  const confirmProductPicker = () => {
    if (!pickerProduct) return;
    const qty = Math.max(1, Math.floor(Number(pickerQty || 0)));
    const parsedPrice = Math.max(0, Math.round(Number(pickerPriceUzs || 0)));
    const defaultPrice = Math.round(unitPriceUzs(pickerProduct));
    const customPriceUzs = parsedPrice !== defaultPrice ? String(parsedPrice) : undefined;
    const isUpdating = cart.some((c) => c.product.id === pickerProduct.id);

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === pickerProduct.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: qty, customPriceUzs };
        return next;
      }
      return [...prev, { product: pickerProduct, quantity: qty, serialNumbers: [], customPriceUzs }];
    });

    toast.success(
      isUpdating
        ? `"${pickerProduct.name}" (${qty} dona) yangilandi`
        : `"${pickerProduct.name}" (${qty} dona) savatga qo'shildi`
    );
    setPickerProduct(null);
  };

  const openPaymentModal = () => {
    if (!cart.length || pickerProduct || posMode !== "sale") return;
    setCashUzs(String(netTotalUzs));
    setCashUsd("0");
    setCardUzs("0");
    setTransferUzs("0");
    setDebtUzs("0");
    setErrorMsg("");
    setPaymentOpen(true);
  };

  useHotkeys(
    {
      F2: () => searchRef.current?.focus(),
      F4: () => discountRef.current?.focus(),
      F9: () => openPaymentModal(),
      Escape: () => {
        setPickerProduct(null);
        setPaymentOpen(false);
      },
    },
    isPosActive
  );

  const saleMutation = useMutation({
    mutationFn: () => {
      if (!activeWarehouseId) throw new Error("Ombor tanlanmagan");
      const idempotencyKey = generateIdempotencyKey();
      return salesApi.createSale(
        {
          warehouse_id: activeWarehouseId,
          customer_id: customerId ? Number(customerId) : null,
          discount_uzs: discountUzs || "0",
          paid_cash_uzs: cashUzs || "0",
          paid_cash_usd: cashUsd || "0",
          paid_card_uzs: cardUzs || "0",
          paid_transfer_uzs: transferUzs || "0",
          debt_uzs: debtUzs || "0",
          items: cart.map((c) => ({
            product_id: c.product.id,
            quantity: c.quantity,
            ...(c.customPriceUzs !== undefined ? { price_uzs: c.customPriceUzs || "0" } : {}),
            serial_numbers: c.serialNumbers,
          })),
        },
        idempotencyKey
      );
    },
    onSuccess: (sale) => {
      setLastReceipt(sale);
      setCart([]);
      setPaymentOpen(false);
      toast.success(`Chek ${sale.receipt_number} muvaffaqiyatli yakunlandi!`);
      if (useAppStore.getState().settings.autoPrintReceipt) {
        window.setTimeout(() => window.print(), 150);
      }
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["receipts"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
    },
    onError: (err: unknown) => {
      const msg = extractSaleErrorMessage(err);
      setErrorMsg(msg);
      toast.error(msg);
    },
  });

  return (
    <>
      {quickCustomerOpen && (
        <QuickCounterpartyModal
          kind="customer"
          onClose={() => setQuickCustomerOpen(false)}
          onCreated={(c) => setCustomerId(String(c.id))}
        />
      )}

      {lastReceipt && <ReceiptPrint sale={lastReceipt} />}
      <div className="flex h-full min-h-0 flex-1 flex-col gap-2 print:hidden">
      {!hasOpenShift && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-slate-800">
          <span className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Savdo qilish uchun kassa smenasi ochilmagan.
          </span>
          <button
            type="button"
            onClick={() => quickOpenShiftMutation.mutate()}
            disabled={quickOpenShiftMutation.isPending}
            className="rounded bg-[#1E40AF] px-3 py-1 font-semibold text-white hover:bg-blue-800"
          >
            {quickOpenShiftMutation.isPending ? "Ochilmoqda..." : "Smenani ochish"}
          </button>
        </div>
      )}
      {/* POS Top Mode Switcher: Sale vs Receipts/Returns */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="grid w-full grid-cols-2 rounded-xl border border-slate-200 bg-white p-1 text-xs md:inline-flex md:w-auto md:rounded-lg md:border-slate-300 md:p-0.5">
          <button
            type="button"
            onClick={() => setPosMode("sale")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-semibold transition-colors md:rounded-md md:py-1.5 ${
              posMode === "sale" ? "bg-[#1E40AF] text-white" : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5" /> Savdo
          </button>
          <button
            type="button"
            onClick={() => setPosMode("receipts")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 font-semibold transition-colors md:rounded-md md:py-1.5 ${
              posMode === "receipts"
                ? "bg-[#1E40AF] text-white"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <Receipt className="h-3.5 w-3.5" /> Cheklar ({receipts.length})
          </button>
        </div>
      </div>

      {posMode === "receipts" ? (
        <POSReceiptsPanel
          hasOpenShift={hasOpenShift}
          onPrintReceipt={(sale) => {
            setLastReceipt(sale);
            window.setTimeout(() => window.print(), 150);
          }}
        />
      ) : (
      <>
      {/* Mobile Native POS Tab Switcher */}
      <div className="grid shrink-0 grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-white p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane("catalog")}
          className={`rounded-lg py-2 text-xs font-bold transition-colors ${
            mobilePane === "catalog" ? "bg-[#1E40AF] text-white" : "text-slate-700"
          }`}
        >
          Tovarlar ({filteredProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane("cart")}
          className={`rounded-lg py-2 text-xs font-bold transition-colors ${
            mobilePane === "cart" ? "bg-[#1E40AF] text-white" : "text-slate-700"
          }`}
        >
          Savat ({cart.reduce((s, c) => s + c.quantity, 0)})
          {cart.length > 0 ? ` • ${formatUzs(netTotalUzs)}` : ""}
        </button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 pb-16 lg:grid-cols-12 lg:pb-0">
      {/* Left: Search & Product Picker */}
      <div
        className={`${
          mobilePane === "catalog" ? "flex" : "hidden lg:flex"
        } min-h-0 flex-col gap-2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2.5 md:rounded md:border-slate-300 md:p-3 lg:col-span-7`}
      >
        <div className="flex shrink-0 items-center gap-2">
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key === "Enter" && search.trim()) {
                e.preventDefault();
                try {
                  const found = await productsApi.byBarcode(search.trim());
                  addToCart(found);
                  setSearch("");
                  toast.success(`${found.name} savatga qo'shildi`);
                } catch {
                  if (filteredProducts.length === 1) {
                    addToCart(filteredProducts[0]);
                    setSearch("");
                  }
                }
              }
            }}
            aria-label="Shtrix-kod, artikul yoki tovar nomi bo'yicha qidirish"
            placeholder="Tovar nomi, artikul yoki shtrix-kod..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-[#1E40AF] md:rounded"
          />
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label="Shtrix-kod skaneri"
            className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 md:rounded"
          >
            <Camera className="h-4 w-4" />
            <span className="hidden sm:inline">Skaner</span>
          </button>
        </div>

        <div className="no-scrollbar flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible md:pb-0">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors md:rounded md:px-2.5 md:py-1 ${
              selectedCategory === "all"
                ? "bg-[#1E40AF] text-white"
                : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 md:border-slate-300 md:bg-white"
            }`}
          >
            Barchasi
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors md:rounded md:px-2.5 md:py-1 ${
                selectedCategory === cat.id
                  ? "bg-[#1E40AF] text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 md:border-slate-300 md:bg-white"
              }`}
            >
              {cat.name}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={inStockOnly}
            onClick={() => setInStockOnly((v) => !v)}
            className={`ml-auto shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition-colors md:rounded md:px-2.5 md:py-1 ${
              inStockOnly
                ? "bg-emerald-700 text-white"
                : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 md:border-slate-300 md:bg-white"
            }`}
          >
            Faqat borlar
          </button>
        </div>

        <div className="grid min-h-0 flex-1 content-start grid-cols-1 gap-2 overflow-y-auto pr-0.5 md:grid-cols-2">
          {productsError ? (
            <div className="col-span-full">
              <QueryErrorBanner onRetry={() => refetchProducts()} />
            </div>
          ) : productsLoading ? (
            <p className="col-span-full py-8 text-center text-xs text-slate-600">Yuklanmoqda...</p>
          ) : filteredProducts.length === 0 ? (
            <div className="col-span-full">
              <EmptyState
                icon={<Package className="h-6 w-6" />}
                title="Mos tovar topilmadi"
                description="Qidiruv yoki kategoriya filtrini o'zgartiring"
              />
            </div>
          ) : (
            filteredProducts.map((p) => {
            const qty = stockByProductId[p.id] ?? 0;
            const inCartQty = cart.find((c) => c.product.id === p.id)?.quantity ?? 0;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => openProductPicker(p)}
                className={`flex flex-col justify-between rounded-xl border p-3 text-left transition-all active:scale-[0.99] md:rounded md:p-2.5 ${
                  inCartQty > 0
                    ? "border-[#1E40AF] bg-blue-50/40"
                    : qty > 0
                      ? "border-slate-200 bg-white hover:border-[#1E40AF] hover:bg-blue-50/40"
                      : "border-slate-200 bg-slate-50 opacity-60 hover:border-slate-300"
                }`}
              >
                {/* Mobile phone view (< 768px): ONLY product name, selling price, stock */}
                <div className="flex w-full items-center justify-between gap-2 md:hidden">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-slate-900">{p.name}</p>
                    <p className="mt-1 font-mono text-[13px] font-bold text-[#1E40AF]">
                      {formatUzs(unitPriceUzs(p))}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone={qty > 0 ? "success" : "danger"}>{qty} dona</Badge>
                    {inCartQty > 0 && <Badge tone="info">Savat: {inCartQty}</Badge>}
                  </div>
                </div>

                {/* Desktop / Tablet view (>= 768px): full card */}
                <div className="hidden w-full flex-col justify-between md:flex">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>{p.sku}</span>
                      <div className="flex items-center gap-1">
                        <Badge tone={qty > 0 ? "success" : "danger"}>Qoldiq: {qty}</Badge>
                        {p.has_serial_number && <Badge tone="info">S/N</Badge>}
                      </div>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      {p.image_url ? (
                        <img
                          src={p.image_url}
                          alt={p.name}
                          className="h-10 w-10 shrink-0 rounded border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 text-slate-400">
                          <Package className="h-4 w-4" />
                        </div>
                      )}
                      <p className="line-clamp-2 text-xs font-semibold text-slate-900">{p.name}</p>
                    </div>
                  </div>
                  <p className="mt-2 font-mono text-xs font-bold text-[#1E40AF]">
                    {formatUzs(unitPriceUzs(p))}
                  </p>
                </div>
              </button>
            );
            })
          )}
        </div>
      </div>

      {/* Right: Cart & Payment Summary */}
      <div
        ref={cartRef}
        className={`${
          mobilePane === "cart" ? "flex" : "hidden lg:flex"
        } min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-3 md:rounded md:border-slate-300 lg:col-span-5`}
      >
        <div className="mb-2 flex shrink-0 items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="text-sm font-bold text-slate-900">Savat ({cart.length})</h3>
          <span className="hidden text-[11px] text-slate-500 md:inline">F2: Qidiruv | F4: Chegirma | F9: To&apos;lov</span>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">

          {cart.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-600">Tovar tanlang</p>
          ) : (
            cart.map((item) => (
              <div
                key={item.product.id}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 p-2.5 text-xs sm:flex-row sm:items-center sm:justify-between md:rounded md:p-2"
              >
                <div className="flex items-start justify-between gap-2 sm:min-w-0 sm:flex-1 sm:flex-col">
                  <p className="font-semibold text-slate-900 sm:w-full sm:truncate">{item.product.name}</p>
                  <button
                    type="button"
                    aria-label={`${item.product.name} ni savatdan olib tashlash`}
                    onClick={() =>
                      setCart((prev) => prev.filter((c) => c.product.id !== item.product.id))
                    }
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 sm:hidden"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <div className="mt-1 hidden items-center gap-1.5 sm:flex">
                    <NumericInput
                      allowDecimal={false}
                      aria-label={`${item.product.name} kelishilgan narxi`}
                      title="Kelishilgan narx (so'm)"
                      value={item.customPriceUzs ?? String(unitPriceUzs(item.product))}
                      onValueChange={(val) =>
                        setCart((prev) =>
                          prev.map((c) =>
                            c.product.id === item.product.id ? { ...c, customPriceUzs: val } : c
                          )
                        )
                      }
                      className="w-28 rounded border border-slate-300 px-1.5 py-0.5 text-right font-mono text-[11px]"
                    />
                    <span className="font-mono text-[11px] text-slate-600">
                      × {item.quantity} = {formatUzs(effectiveItemPrice(item) * item.quantity)}
                    </span>
                  </div>
                </div>

                {/* Mobile Cart Controls Row */}
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 sm:hidden">
                  <NumericInput
                    allowDecimal={false}
                    aria-label={`${item.product.name} kelishilgan narxi`}
                    value={item.customPriceUzs ?? String(unitPriceUzs(item.product))}
                    onValueChange={(val) =>
                      setCart((prev) =>
                        prev.map((c) =>
                          c.product.id === item.product.id ? { ...c, customPriceUzs: val } : c
                        )
                      )
                    }
                    className="compact-control h-9 w-28 rounded-xl border border-slate-300 px-2 text-right font-mono text-xs font-semibold"
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Kamaytirish"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((c) =>
                            c.product.id === item.product.id
                              ? { ...c, quantity: Math.max(1, c.quantity - 1) }
                              : c
                          )
                        )
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 active:scale-95"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center font-mono text-xs font-bold">{item.quantity}</span>
                    <button
                      type="button"
                      aria-label="Oshirish"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((c) =>
                            c.product.id === item.product.id ? { ...c, quantity: c.quantity + 1 } : c
                          )
                        )
                      }
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#1E40AF]">
                    {formatUzs(effectiveItemPrice(item) * item.quantity)}
                  </span>
                </div>

                {/* Desktop Cart Controls */}
                <div className="hidden items-center gap-1 sm:flex">
                  <NumericInput
                    allowDecimal={false}
                    value={item.quantity}
                    onValueChange={(val) => {
                      const q = Math.max(1, Number(val || 1));
                      setCart((prev) =>
                        prev.map((c) =>
                          c.product.id === item.product.id ? { ...c, quantity: q } : c
                        )
                      );
                    }}
                    className="w-16 rounded border border-slate-300 px-1.5 py-1 text-center font-mono text-xs"
                  />
                  <button
                    type="button"
                    aria-label={`${item.product.name} ni savatdan olib tashlash`}
                    onClick={() =>
                      setCart((prev) => prev.filter((c) => c.product.id !== item.product.id))
                    }
                    className="p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="mt-3 shrink-0 space-y-2 border-t border-slate-200 pt-3">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="pos-discount-uzs">
              Chegirma (UZS) <span className="hidden md:inline">[F4]</span>:
            </label>
            <NumericInput
              id="pos-discount-uzs"
              ref={discountRef}
              value={discountUzs}
              onValueChange={setDiscountUzs}
              className="compact-control w-32 rounded-xl border border-slate-300 px-2.5 py-1.5 text-right font-mono text-xs md:rounded md:px-2 md:py-1"
            />
          </div>
          <div className="flex items-center justify-between text-sm font-bold text-slate-900">
            <span>Jami to&apos;lov:</span>
            <span className="font-mono text-[#1E40AF]">{formatUzs(netTotalUzs)}</span>
          </div>
          <button
            type="button"
            onClick={openPaymentModal}
            disabled={cart.length === 0}
            className="w-full rounded-xl bg-[#1E40AF] py-3 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50 md:rounded md:py-2.5"
          >
            <span className="hidden md:inline">[F9] </span>To&apos;lovga o&apos;tish
          </button>

          {lastReceipt && (
            <div className="flex items-center justify-between rounded bg-emerald-50 p-2 text-xs text-emerald-800">
              <span>Chek {lastReceipt.receipt_number} yakunlandi</span>
              <button
                onClick={() => window.print()}
                className="flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-semibold"
              >
                <Printer className="h-3 w-3" /> Chop etish
              </button>
            </div>
          )}
        </div>
      </div>

      {scannerOpen && (
        <BarcodeScannerModal
          onClose={() => setScannerOpen(false)}
          onDetected={async (code) => {
            setScannerOpen(false);
            try {
              const product = await productsApi.byBarcode(code);
              addToCart(product);
            } catch {
              setSearch(code);
            }
          }}
        />
      )}

      {pickerProduct && (() => {
        const stockQty = stockByProductId[pickerProduct.id] ?? 0;
        const existingInCart = cart.find((c) => c.product.id === pickerProduct.id);
        const stdPriceUzs = Math.round(unitPriceUzs(pickerProduct));
        const qtyNum = Math.max(0, Math.floor(Number(pickerQty || 0)));
        const priceNum = Math.max(0, Math.round(Number(pickerPriceUzs || 0)));
        const lineTotalUzs = qtyNum * priceNum;
        const isCustomPrice = priceNum !== stdPriceUzs;

        return (
          <Modal
            title={pickerProduct.name}
            onClose={() => setPickerProduct(null)}
            maxWidthClass="max-w-sm"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                confirmProductPicker();
              }}
              className="space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <Badge tone={stockQty > 0 ? "success" : "danger"}>Omborda: {stockQty} dona</Badge>
                  {existingInCart && (
                    <Badge tone="info">Savatda: {existingInCart.quantity} dona</Badge>
                  )}
                </div>
                <span className="font-mono text-[11px] text-slate-600">
                  Standart: {formatUzs(stdPriceUzs)}
                </span>
              </div>

              <div>
                <label htmlFor="pos-picker-qty" className="mb-1 block font-semibold text-slate-700">
                  Soni (dona)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Sonini kamaytirish"
                    onClick={() => setPickerQty(String(Math.max(1, (qtyNum || 1) - 1)))}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 active:bg-slate-200"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <NumericInput
                    id="pos-picker-qty"
                    autoFocus
                    allowDecimal={false}
                    value={pickerQty}
                    onFocus={(e) => e.currentTarget.select()}
                    onValueChange={setPickerQty}
                    className="h-10 w-full rounded border border-slate-300 px-3 text-center font-mono text-sm font-bold text-slate-900 focus:border-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                  />
                  <button
                    type="button"
                    aria-label="Sonini oshirish"
                    onClick={() => setPickerQty(String((qtyNum || 0) + 1))}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100 active:bg-slate-200"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                {qtyNum > stockQty && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-700">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Omborda faqat {stockQty} dona mavjud
                  </p>
                )}
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="pos-picker-price" className="font-semibold text-slate-700">
                    Sotilish narxi (so&apos;m)
                  </label>
                  {isCustomPrice && (
                    <button
                      type="button"
                      onClick={() => setPickerPriceUzs(String(stdPriceUzs))}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1E40AF] hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" /> Standart narx
                    </button>
                  )}
                </div>
                <NumericInput
                  id="pos-picker-price"
                  allowDecimal={false}
                  value={pickerPriceUzs}
                  onFocus={(e) => e.currentTarget.select()}
                  onValueChange={setPickerPriceUzs}
                  className="h-10 w-full rounded border border-slate-300 px-3 text-right font-mono text-sm font-bold text-slate-900 focus:border-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                />
                {shopRate > 0 && (
                  <p className="mt-1 text-right font-mono text-[11px] text-slate-500">
                    ≈ {formatUsd(priceNum / shopRate)}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between rounded border border-blue-200 bg-blue-50/70 px-3 py-2">
                <span className="font-medium text-slate-700">
                  Jami ({qtyNum || 0} × {formatUzs(priceNum)}):
                </span>
                <span className="font-mono text-sm font-bold text-[#1E40AF]">
                  {formatUzs(lineTotalUzs)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPickerProduct(null)}
                  className="rounded border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Bekor
                </button>
                <button
                  type="submit"
                  disabled={qtyNum < 1}
                  className="rounded bg-[#1E40AF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {existingInCart ? "Savatni yangilash" : "Savatga qo'shish"}
                </button>
              </div>
            </form>
          </Modal>
        );
      })()}

      {paymentOpen && (
        <Modal title={`Aralash to'lov — ${formatUzs(netTotalUzs)}`} onClose={() => setPaymentOpen(false)}>
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-1.5 pb-1 sm:flex sm:flex-wrap">
                {(
                  [
                    ["To'liq Naqd", "cash"],
                    ["To'liq Karta", "card"],
                    ["To'liq O'tkazma", "transfer"],
                    ["To'liq Nasiya", "debt"],
                  ] as const
                ).map(([label, mode]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      const val = String(Math.round(netTotalUzs));
                      setCashUzs(mode === "cash" ? val : "0");
                      setCashUsd("0");
                      setCardUzs(mode === "card" ? val : "0");
                      setTransferUzs(mode === "transfer" ? val : "0");
                      setDebtUzs(mode === "debt" ? val : "0");
                    }}
                    className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:border-[#1E40AF] hover:bg-blue-50 hover:text-[#1E40AF] md:rounded md:px-2 md:py-1"
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="pos-pay-cash-uzs">Naqd (UZS):</label>
                <NumericInput
                  id="pos-pay-cash-uzs"
                  value={cashUzs}
                  onValueChange={setCashUzs}
                  className="h-10 w-40 rounded-xl border border-slate-300 px-2.5 py-1 text-right font-mono md:h-auto md:rounded md:px-2"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="pos-pay-cash-usd">Naqd (USD):</label>
                <NumericInput
                  id="pos-pay-cash-usd"
                  value={cashUsd}
                  onValueChange={setCashUsd}
                  className="h-10 w-40 rounded-xl border border-slate-300 px-2.5 py-1 text-right font-mono md:h-auto md:rounded md:px-2"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="pos-pay-card-uzs">Plastik karta (UZS):</label>
                <NumericInput
                  id="pos-pay-card-uzs"
                  value={cardUzs}
                  onValueChange={setCardUzs}
                  className="h-10 w-40 rounded-xl border border-slate-300 px-2.5 py-1 text-right font-mono md:h-auto md:rounded md:px-2"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="pos-pay-transfer-uzs">O&apos;tkazma (UZS):</label>
                <NumericInput
                  id="pos-pay-transfer-uzs"
                  value={transferUzs}
                  onValueChange={setTransferUzs}
                  className="h-10 w-40 rounded-xl border border-slate-300 px-2.5 py-1 text-right font-mono md:h-auto md:rounded md:px-2"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="pos-pay-debt-uzs">Nasiya (UZS):</label>
                <NumericInput
                  id="pos-pay-debt-uzs"
                  value={debtUzs}
                  onValueChange={setDebtUzs}
                  className="h-10 w-40 rounded-xl border border-slate-300 px-2.5 py-1 text-right font-mono md:h-auto md:rounded md:px-2"
                />
              </div>
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                <label>Mijoz (Nasiya uchun):</label>
                <ReferenceSelect
                  className="w-full sm:w-48"
                  value={customerId}
                  onChange={setCustomerId}
                  placeholder="Tanlanmagan"
                  options={customers.map((c) => ({ value: c.id, label: c.full_name }))}
                  onCreateClick={() => setQuickCustomerOpen(true)}
                  createTitle="Yangi mijoz yaratish"
                />
              </div>
              <div className={`rounded px-2.5 py-1.5 text-xs font-semibold ${
                paymentDiffUzs < 0
                  ? "bg-red-50 text-red-700"
                  : paymentDiffUzs > 0
                    ? "bg-emerald-50 text-emerald-800"
                    : "bg-slate-100 text-slate-800"
              }`}>
                {paymentDiffUzs < 0
                  ? `Yetmayapti: ${formatUzs(Math.abs(paymentDiffUzs))}`
                  : paymentDiffUzs > 0
                    ? `Qaytim (sdacha): ${formatUzs(paymentDiffUzs)}`
                    : "To'lov summasi to'liq qoplandi"}
              </div>
              {errorMsg && <p className="text-red-600">{errorMsg}</p>}
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setPaymentOpen(false)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs"
              >
                Bekor
              </button>
              <button
                onClick={() => saleMutation.mutate()}
                disabled={saleMutation.isPending}
                className="rounded bg-[#1E40AF] px-4 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
              >
                {saleMutation.isPending ? "Saqlanmoqda..." : "Chekni yopish"}
              </button>
            </div>
        </Modal>
      )}
      </div>

      {/* Mobile/Tablet Sticky POS Quick-Action Bar (catalog view only) */}
      {mobilePane === "catalog" && (
        <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 flex items-center gap-2 border-t border-slate-200 bg-white/95 px-3 py-2 shadow-[0_-2px_10px_rgba(15,23,42,0.06)] backdrop-blur-sm print:hidden md:bottom-0 md:left-52 lg:hidden">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            aria-label="Shtrix-kod skaneri"
            className="flex h-10 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 active:scale-95"
          >
            <Camera className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("cart")}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 active:scale-95"
          >
            <ShoppingCart className="h-4 w-4" /> Savat ({cart.reduce((s, c) => s + c.quantity, 0)})
          </button>
          <button
            type="button"
            onClick={openPaymentModal}
            disabled={cart.length === 0}
            className="h-10 shrink-0 rounded-xl bg-[#1E40AF] px-4 text-xs font-bold text-white shadow-xs active:scale-95 hover:bg-blue-800 disabled:opacity-50"
          >
            To&apos;lov {cart.length > 0 ? `(${formatUzs(netTotalUzs)})` : ""}
          </button>
        </div>
      )}
      </>
      )}
      </div>
    </>
  );
};

