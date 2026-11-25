import React, { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, History, Loader2, Pencil, Percent, Plus, Printer, QrCode, Trash2, Upload } from "lucide-react";
import { productsApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import { QrLabelsModal } from "../../components/QrLabelsModal";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Modal } from "../../components/ui/Modal";
import { NumericInput } from "../../components/ui/NumericInput";
import { QueryErrorBanner } from "../../components/ui/primitives";
import { useAppStore } from "../../store/useAppStore";
import { toast } from "../../store/useToastStore";
import type { Category, Product, ProductMovement } from "../../types";
import { convertUsdToUzs, formatDateTime, formatUsd, formatUzs } from "../../utils/format";
import { HISTORY_KIND_LABELS, translateLabel } from "../../utils/labels";
import { downloadXlsx, parseXlsx } from "../../utils/xlsx";

export const ProductsPage: React.FC = () => {
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<"products" | "categories">("products");
  const [historyProduct, setHistoryProduct] = useState<Product | null>(null);
  const [tagProduct, setTagProduct] = useState<Product | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [qrProducts, setQrProducts] = useState<Product[] | null>(null);
  const [confirmState, setConfirmState] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);
  const user = useAppStore((s) => s.user);
  const shopRate = useAppStore((s) => s.shopRate);
  const queryClient = useQueryClient();

  const canManage = Boolean(
    user?.is_superuser || user?.role === "ADMIN" || user?.role === "WAREHOUSE"
  );

  // Product modal state
  const [prodModal, setProdModal] = useState(false);
  const [editingProd, setEditingProd] = useState<Product | null>(null);
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [hasSerial, setHasSerial] = useState(false);
  const [warrantyMonths, setWarrantyMonths] = useState("12");
  const [costUsd, setCostUsd] = useState("0.00");
  const [sellUsd, setSellUsd] = useState("0.00");
  const [fixedUzs, setFixedUzs] = useState("");
  const [imageUrl, setImageUrl] = useState("");

  const handleImageFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 240;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setImageUrl(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  // Category modal state
  const [catModal, setCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState("");

  // Bulk markup modal
  const [markupModal, setMarkupModal] = useState(false);
  const [markupPercent, setMarkupPercent] = useState("20");
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const isAdmin = Boolean(user?.is_superuser || user?.role === "ADMIN");

  const {
    data: products = [],
    isLoading: productsLoading,
    isError: productsError,
    refetch: refetchProducts,
  } = useQuery({
    queryKey: ["products", search],
    queryFn: () => productsApi.list(search),
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: productsApi.categories,
  });

  const { data: productMovements = [], isLoading: movementsLoading, isError: movementsError } = useQuery({
    queryKey: ["product-movements", historyProduct?.id],
    queryFn: () => productsApi.movements(historyProduct!.id),
    enabled: Boolean(historyProduct),
  });

  const openCreateProduct = () => {
    setEditingProd(null);
    setName("");
    setSku("");
    setBarcode("");
    setCategoryId(categories[0] ? String(categories[0].id) : "");
    setHasSerial(false);
    setWarrantyMonths("12");
    setCostUsd("0.00");
    setSellUsd("0.00");
    setFixedUzs("");
    setImageUrl("");
    setProdModal(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProd(p);
    setName(p.name);
    setSku(p.sku);
    setBarcode(p.barcode);
    setCategoryId(String(p.category));
    setHasSerial(p.has_serial_number);
    setWarrantyMonths(String(p.warranty_months));
    setCostUsd(p.cost_price_usd ?? "0.00");
    setSellUsd(p.selling_price_usd);
    setFixedUzs(p.fixed_price_uzs ?? "");
    setImageUrl(p.image_url ?? "");
    setProdModal(true);
  };

  const saveProductMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name,
        sku,
        barcode,
        category: Number(categoryId),
        has_serial_number: hasSerial,
        warranty_months: Number(warrantyMonths) || 12,
        cost_price_usd: costUsd || "0.00",
        selling_price_usd: sellUsd || "0.00",
        fixed_price_uzs: fixedUzs.trim() ? fixedUzs.trim() : null,
        image_url: imageUrl.trim(),
      };
      return editingProd
        ? productsApi.updateProduct(editingProd.id, payload)
        : productsApi.createProduct(payload);
    },
    onSuccess: () => {
      setProdModal(false);
      toast.success("Tovar saqlandi");
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: () => toast.error("Tovarni saqlashda xatolik (artikul yoki shtrix-kod band bo'lishi mumkin)"),
  });

  const deleteProductMutation = useMutation({
    mutationFn: (id: number) => productsApi.deleteProduct(id),
    onSuccess: () => {
      toast.success("Tovar o'chirildi");
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: () => toast.error("Tovarni o'chirishda xatolik (savdo/ombor hujjatlariga bog'langan bo'lishi mumkin)"),
  });

  const saveCategoryMutation = useMutation({
    mutationFn: () =>
      editingCat
        ? productsApi.updateCategory(editingCat.id, { name: catName })
        : productsApi.createCategory({ name: catName }),
    onSuccess: () => {
      setCatModal(false);
      toast.success("Kategoriya saqlandi");
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: () => toast.error("Kategoriyani saqlashda xatolik"),
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: number) => productsApi.deleteCategory(id),
    onSuccess: () => {
      toast.success("Kategoriya o'chirildi");
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: () => toast.error("Kategoriyani o'chirishda xatolik (ichida tovarlar bor bo'lishi mumkin)"),
  });

  const bulkMarkupMutation = useMutation({
    mutationFn: () =>
      productsApi.bulkPriceSet(
        products.map((p) => ({ product_id: p.id, markup_percent: markupPercent }))
      ),
    onSuccess: (res) => {
      setMarkupModal(false);
      toast.success(`${res.updated} ta tovar narxi +${markupPercent}% bilan yangilandi`);
      queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: () => toast.error("Narx belgilashda xatolik"),
  });

  const handleXlsxImport = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      const matrix = await parseXlsx(file);
      const dataRows = matrix.slice(1).filter((r) => r.some((cell) => cell && cell.trim() !== ""));
      if (dataRows.length === 0) {
        toast.error("XLSX faylda tovar qatorlari topilmadi");
        return;
      }
      const stamp = Date.now();
      const stampTail = String(stamp).slice(-6);
      const payloadItems: Array<{
        name: string;
        sku: string;
        barcode: string;
        category_name: string;
        cost_price_usd: string;
        selling_price_usd: string;
        fixed_price_uzs: string | null;
        warranty_months: number;
        has_serial_number: boolean;
      }> = [];
      let skippedEmpty = 0;

      for (let i = 0; i < dataRows.length; i++) {
        const r = dataRows[i];
        const prodName = (r[0] ?? "").trim();
        if (!prodName) {
          skippedEmpty++;
          continue;
        }
        const seq = String(i + 1).padStart(4, "0");
        const prodSku = (r[1] ?? "").trim() || `ART-${stampTail}-${seq}`;
        const prodBarcode = (r[2] ?? "").trim() || `478${stampTail}${seq}`;
        const catNameRaw = (r[3] ?? "").trim() || "Umumiy";
        const costVal = String(Number((r[4] ?? "0").replace(/\s+/g, "").replace(",", ".")) || 0);
        const sellVal = String(Number((r[5] ?? "0").replace(/\s+/g, "").replace(",", ".")) || 0);
        const fixedRaw = (r[6] ?? "").replace(/\s+/g, "").replace(",", ".");
        const fixedVal = fixedRaw && Number(fixedRaw) > 0 ? fixedRaw : null;
        const warrantyVal = Number(r[7] ?? 12) || 12;
        const snFlag = ["ha", "yes", "true", "1"].includes((r[8] ?? "").trim().toLowerCase());

        payloadItems.push({
          name: prodName,
          sku: prodSku,
          barcode: prodBarcode,
          category_name: catNameRaw,
          cost_price_usd: costVal,
          selling_price_usd: sellVal,
          fixed_price_uzs: fixedVal,
          warranty_months: warrantyVal,
          has_serial_number: snFlag,
        });
      }

      if (payloadItems.length === 0) {
        toast.error("Tovar nomi kiritilgan qatorlar topilmadi");
        return;
      }

      setImportProgress({ done: 0, total: payloadItems.length });
      const CHUNK_SIZE = 200;
      let totalCreated = 0;
      let totalBackendFailed = 0;
      for (let start = 0; start < payloadItems.length; start += CHUNK_SIZE) {
        const chunk = payloadItems.slice(start, start + CHUNK_SIZE);
        const res = await productsApi.bulkImportProducts(chunk);
        totalCreated += res.created;
        totalBackendFailed += res.failed;
        setImportProgress({
          done: Math.min(start + chunk.length, payloadItems.length),
          total: payloadItems.length,
        });
      }

      const totalFailed = skippedEmpty + totalBackendFailed;
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      if (totalCreated > 0) {
        toast.success(
          `${totalCreated} ta tovar XLSX dan import qilindi${totalFailed ? ` (${totalFailed} ta o'tkazib yuborildi)` : ""}`
        );
      } else {
        toast.error("Tovarlarni import qilib bo'lmadi (SKU/shtrix-kod takrorlangan yoki format noto'g'ri)");
      }
    } catch {
      toast.error("XLSX faylni o'qishda xatolik");
    } finally {
      setImporting(false);
      setImportProgress(null);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const allSelected = products.length > 0 && products.every((p) => selectedIds.includes(p.id));
  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(products.map((p) => p.id));
    }
  };

  const productColumns = [
    {
      key: "select",
      header: (
        <input
          type="checkbox"
          checked={allSelected}
          onChange={toggleSelectAll}
          aria-label="Barchasini tanlash"
          title={allSelected ? "Tanlovni bekor qilish" : "Barchasini tanlash"}
        />
      ),
      align: "center" as const,
      sortable: false,
      render: (p: Product) => (
        <input
          type="checkbox"
          checked={selectedIds.includes(p.id)}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleSelect(p.id)}
          aria-label={`${p.name} tanlash`}
        />
      ),
    },
    { key: "sku", header: "Artikul", render: (p: Product) => p.sku },
    {
      key: "name",
      header: "Tovar nomi",
      render: (p: Product) => (
        <div className="flex items-center gap-2">
          {p.image_url && (
            <img
              src={p.image_url}
              alt={p.name}
              className="h-7 w-7 shrink-0 rounded border border-slate-200 object-cover"
            />
          )}
          <span>{p.name}</span>
        </div>
      ),
    },
    { key: "barcode", header: "Shtrix-kod", render: (p: Product) => p.barcode },
    { key: "cat", header: "Kategoriya", render: (p: Product) => p.category_name },
    {
      key: "sn",
      header: "S/N",
      align: "center" as const,
      render: (p: Product) => (p.has_serial_number ? "Ha" : "—"),
    },
    ...(canManage
      ? [
          {
            key: "cost",
            header: "Tannarx ($)",
            align: "right" as const,
            render: (p: Product) => formatUsd(p.cost_price_usd),
          },
        ]
      : []),
    {
      key: "sell_usd",
      header: "Sotuv ($)",
      align: "right" as const,
      render: (p: Product) => formatUsd(p.selling_price_usd),
    },
    {
      key: "sell_uzs",
      header: "Sotuv (UZS)",
      align: "right" as const,
      render: (p: Product) =>
        p.fixed_price_uzs
          ? formatUzs(p.fixed_price_uzs)
          : shopRate
            ? formatUzs(convertUsdToUzs(p.selling_price_usd, shopRate))
            : formatUzs(p.price_uzs),
    },
    {
      key: "actions",
      header: "Amallar",
      align: "center" as const,
      render: (p: Product) => (
        <div className="flex items-center justify-center gap-1.5">
          <button
            onClick={(e) => {
              e.stopPropagation();
              setQrProducts([p]);
            }}
            aria-label="QR-kod chiqarish"
            title="QR-kod chiqarish"
            className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
          >
            <QrCode className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setTagProduct(p);
            }}
            aria-label="Narx yorlig'ini chop etish"
            title="Narx yorlig'i (chop etish)"
            className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setHistoryProduct(p);
            }}
            aria-label="Tovar harakati tarixi"
            title="Harakat tarixi"
            className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
          >
            <History className="h-3.5 w-3.5" />
          </button>
          {canManage && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  openEditProduct(p);
                }}
                aria-label="Tahrirlash"
                className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmState({
                    message: `'${p.name}' o'chirilsinmi?`,
                    onConfirm: () => deleteProductMutation.mutate(p.id),
                  });
                }}
                aria-label="O'chirish"
                className="rounded p-1 text-slate-600 hover:bg-red-100 hover:text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Tovarlar bo'limlari" className="flex items-center gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "products"}
            onClick={() => setTab("products")}
            className={`rounded px-3 py-1.5 text-xs font-semibold ${
              tab === "products" ? "bg-[#1E40AF] text-white" : "border border-slate-300 bg-white"
            }`}
          >
            Tovarlar
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "categories"}
            onClick={() => setTab("categories")}
            className={`rounded px-3 py-1.5 text-xs font-semibold ${
              tab === "categories" ? "bg-[#1E40AF] text-white" : "border border-slate-300 bg-white"
            }`}
          >
            Kategoriyalar
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === "products" && (
            <input
              type="search"
              aria-label="Tovar nomi, artikul yoki shtrix-kod bo'yicha qidirish"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nomi, artikul yoki shtrix-kod..."
              className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs sm:w-64"
            />
          )}
          {tab === "products" && products.length > 0 && (
            <button
              type="button"
              onClick={() =>
                downloadXlsx(
                  "tovarlar.xlsx",
                  ["Nomi", "Artikul (SKU)", "Shtrix-kod", "Kategoriya", "Tannarx ($)", "Sotuv narxi ($)", "Fiks narx (UZS)", "Kafolat (oy)", "S/N"],
                  products.map((p) => [
                    p.name,
                    p.sku,
                    p.barcode || "",
                    p.category_name,
                    Number(p.cost_price_usd || 0),
                    Number(p.selling_price_usd || 0),
                    p.fixed_price_uzs ? Number(p.fixed_price_uzs) : "",
                    p.warranty_months,
                    p.has_serial_number ? "Ha" : "Yo'q",
                  ])
                )
              }
              className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> XLSX eksport
            </button>
          )}
          {canManage && tab === "products" && (
            <>
              <button
                type="button"
                onClick={() =>
                  downloadXlsx(
                    "tovarlar-namuna.xlsx",
                    ["Nomi", "Artikul (SKU)", "Shtrix-kod", "Kategoriya", "Tannarx ($)", "Sotuv narxi ($)", "Fiks narx (UZS)", "Kafolat (oy)", "S/N (Ha/Yo'q)"],
                    [["ASUS ROG Mouse", "SKU-1001", "478000000001", "Aksessuarlar", 25, 35, "", 12, "Yo'q"]]
                  )
                }
                className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Namuna XLSX
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".xlsx"
                tabIndex={-1}
                aria-label="XLSX fayl tanlash"
                className="hidden"
                onChange={(e) => handleXlsxImport(e.target.files?.[0])}
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => importInputRef.current?.click()}
                className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                <Upload className="h-3.5 w-3.5" /> {importing ? "Import..." : "XLSX import"}
              </button>
            </>
          )}
          {tab === "products" && selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() =>
                setQrProducts(products.filter((p) => selectedIds.includes(p.id)))
              }
              className="flex items-center gap-1 rounded border border-blue-600 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-[#1E40AF] hover:bg-blue-100"
            >
              <QrCode className="h-3.5 w-3.5" /> QR-kod ({selectedIds.length})
            </button>
          )}
          {isAdmin && tab === "products" && products.length > 0 && (
            <button
              onClick={() => setMarkupModal(true)}
              className="flex items-center gap-1 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <Percent className="h-3.5 w-3.5" /> Ustama (%)
            </button>
          )}
          {canManage && tab === "products" && (
            <button
              onClick={openCreateProduct}
              className="flex items-center gap-1 rounded bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" /> Yangi tovar
            </button>
          )}
          {canManage && tab === "categories" && (
            <button
              onClick={() => {
                setEditingCat(null);
                setCatName("");
                setCatModal(true);
              }}
              className="flex items-center gap-1 rounded bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" /> Yangi kategoriya
            </button>
          )}
        </div>
      </div>

      {importing && (
        <div
          role="status"
          aria-live="polite"
          className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900"
        >
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#1E40AF]" aria-hidden="true" />
              {importProgress
                ? `Tovarlar import qilinmoqda: ${importProgress.done} / ${importProgress.total}`
                : "XLSX fayl o'qilmoqda..."}
            </span>
            {importProgress && importProgress.total > 0 && (
              <span className="font-mono">
                {Math.round((importProgress.done / importProgress.total) * 100)}%
              </span>
            )}
          </div>
          {importProgress && importProgress.total > 0 && (
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-blue-200">
              <div
                className="h-full bg-[#1E40AF] transition-all"
                style={{ width: `${Math.round((importProgress.done / importProgress.total) * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {tab === "products" ? (
        <>
          {productsError && <QueryErrorBanner onRetry={() => refetchProducts()} />}
          <DataGrid<Product>
            rows={products}
            columns={productColumns}
            getRowKey={(p) => p.id}
            isLoading={productsLoading}
            onRowActivate={(p) => setHistoryProduct(p)}
          />
        </>
      ) : (
        <DataGrid<Category>
          rows={categories}
          getRowKey={(c) => c.id}
          columns={[
            { key: "id", header: "ID", render: (c) => c.id },
            { key: "name", header: "Nomi", render: (c) => c.name },
            ...(canManage
              ? [
                  {
                    key: "actions",
                    header: "Amallar",
                    align: "center" as const,
                    render: (c: Category) => (
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => {
                            setEditingCat(c);
                            setCatName(c.name);
                            setCatModal(true);
                          }}
                          className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmState({
                              message: `'${c.name}' o'chirilsinmi?`,
                              onConfirm: () => deleteCategoryMutation.mutate(c.id),
                            })
                          }
                          aria-label="Kategoriyani o'chirish"
                          className="rounded p-1 text-slate-600 hover:bg-red-100 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {prodModal && (
        <Modal
          onClose={() => setProdModal(false)}
          title={editingProd ? `Tahrirlash: ${editingProd.name}` : "Yangi tovar qo'shish"}
          maxWidthClass="max-w-lg"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveProductMutation.mutate();
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="col-span-2">
                <label className="mb-1 block font-medium">Nomi *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Artikul (SKU) *</label>
                <input
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Shtrix-kod *</label>
                <input
                  required
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Kategoriya *</label>
                <select
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Kafolat (oy)</label>
                <NumericInput
                  allowDecimal={false}
                  value={warrantyMonths}
                  onValueChange={setWarrantyMonths}
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Tannarx ($)</label>
                <NumericInput
                  disabled
                  value={costUsd}
                  onValueChange={setCostUsd}
                  className="w-full cursor-not-allowed rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-mono text-slate-600"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium text-slate-600">Sotuv narxi ($)</label>
                <NumericInput
                  disabled
                  value={sellUsd}
                  onValueChange={setSellUsd}
                  className="w-full cursor-not-allowed rounded border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-mono text-slate-600"
                />
              </div>
              <p className="col-span-2 text-[11px] text-slate-500">
                Tannarx va sotuv narxi &laquo;Tovar kirim&raquo; hujjati tasdiqlanganda avtomatik belgilanadi.
              </p>
              <div className="col-span-2">
                <label className="mb-1 block font-medium">Qat&apos;iy so&apos;m narxi (ixtiyoriy)</label>
                <NumericInput
                  value={fixedUzs}
                  onValueChange={setFixedUzs}
                  placeholder="Bo'sh qolsa USD × kurs bilan hisoblanadi"
                  className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div className="col-span-2 space-y-1.5">
                <label className="block font-medium">Tovar rasmi (ixtiyoriy)</label>
                <div className="flex items-center gap-2">
                  {imageUrl && (
                    <img
                      src={imageUrl}
                      alt="Rasm"
                      className="h-10 w-10 shrink-0 rounded border border-slate-300 object-cover"
                    />
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleImageFile(e.target.files?.[0])}
                    className="w-full text-[11px] file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2.5 file:py-1 file:text-xs file:font-medium hover:file:bg-slate-200"
                  />
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl("")}
                      className="shrink-0 rounded border border-red-200 px-2 py-1 text-[11px] text-red-700 hover:bg-red-50"
                    >
                      O&apos;chirish
                    </button>
                  )}
                </div>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={hasSerial}
                onChange={(e) => setHasSerial(e.target.checked)}
              />
              Seriya raqami (S/N / IMEI) hisobi yuritiladi
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProdModal(false)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs"
              >
                Bekor
              </button>
              <button
                type="submit"
                disabled={saveProductMutation.isPending}
                className="rounded bg-[#1E40AF] px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Saqlash
              </button>
            </div>
          </form>
        </Modal>
      )}

      {catModal && (
        <Modal
          onClose={() => setCatModal(false)}
          title={editingCat ? "Kategoriyani tahrirlash" : "Yangi kategoriya"}
          maxWidthClass="max-w-sm"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveCategoryMutation.mutate();
            }}
            className="space-y-3"
          >
            <input
              required
              autoFocus
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Kategoriya nomi"
              className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCatModal(false)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs"
              >
                Bekor
              </button>
              <button
                type="submit"
                disabled={saveCategoryMutation.isPending}
                className="rounded bg-white px-3 py-1.5 text-xs font-semibold"
              >
                Saqlash
              </button>
            </div>
          </form>
        </Modal>
      )}
      {markupModal && (
        <Modal title="Ommaviy narx belgilash (Ustama %)" onClose={() => setMarkupModal(false)} maxWidthClass="max-w-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              bulkMarkupMutation.mutate();
            }}
            className="space-y-3 text-xs"
          >
            <p className="text-slate-600">
              Ro&apos;yxatdagi barcha <strong>{products.length}</strong> ta tovarning sotuv narxi tannarx ustiga foiz qo&apos;shib yangilanadi.
            </p>
            <div>
              <label className="mb-1 block font-medium">Ustama foizi (%)</label>
              <NumericInput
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
                onClick={() => setMarkupModal(false)}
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
      )}
      {historyProduct && (
        <Modal
          onClose={() => setHistoryProduct(null)}
          title={`${historyProduct.name} — Tovar profili va harakati`}
          maxWidthClass="max-w-3xl"
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
              <div>
                <span className="text-slate-600">Artikul (SKU):</span>
                <p className="font-mono font-semibold text-slate-900">{historyProduct.sku}</p>
              </div>
              <div>
                <span className="text-slate-600">Shtrix-kod:</span>
                <p className="font-mono font-semibold text-slate-900">{historyProduct.barcode}</p>
              </div>
              <div>
                <span className="text-slate-600">Kategoriya:</span>
                <p className="font-semibold text-slate-900">{historyProduct.category_name}</p>
              </div>
              <div>
                <span className="text-slate-600">Sotuv narxi:</span>
                <p className="font-mono font-semibold text-[#1E40AF]">
                  {formatUsd(historyProduct.selling_price_usd)}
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
                    <span className={m.quantity_change >= 0 ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>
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
      )}
      {tagProduct && (
        <Modal
          onClose={() => setTagProduct(null)}
          title="Tovar narx yorlig'i (Price Tag)"
          maxWidthClass="max-w-xs"
        >
          <div className="space-y-3 text-center">
            <div className="rounded border-2 border-dashed border-slate-400 bg-white p-4 text-slate-900">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {tagProduct.category_name}
              </p>
              <p className="mt-1 text-sm font-bold leading-snug">{tagProduct.name}</p>
              <p className="mt-2 font-mono text-lg font-extrabold text-[#1E40AF]">
                {tagProduct.fixed_price_uzs
                  ? formatUzs(tagProduct.fixed_price_uzs)
                  : shopRate
                    ? formatUzs(convertUsdToUzs(tagProduct.selling_price_usd, shopRate))
                    : formatUsd(tagProduct.selling_price_usd)}
              </p>
              <div className="mt-2 border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-700">
                <div>SKU: {tagProduct.sku}</div>
                {tagProduct.barcode && <div>|||||||| {tagProduct.barcode} ||||||||</div>}
              </div>
            </div>
            <div className="flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setTagProduct(null)}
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
      )}

      {qrProducts && (
        <QrLabelsModal
          products={qrProducts}
          shopRate={shopRate}
          onClose={() => setQrProducts(null)}
        />
      )}

      {confirmState && (
        <ConfirmModal
          open
          message={confirmState.message}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => {
            confirmState.onConfirm();
            setConfirmState(null);
          }}
        />
      )}
    </div>
  );
};
