import type { Product } from "../../types";
import { downloadXlsx, normalizeSpreadsheetCode } from "../../utils/xlsx";

export const INITIAL_BALANCE_TEMPLATE_HEADERS = [
  "Artikul (SKU)",
  "Shtrix-kod",
  "Tovar nomi",
  "Kategoriya",
  "Soni",
  "Tannarx ($)",
  "Sotuv narxi ($)",
  "Seriya raqamlari (S/N)",
];

export interface InitialBalanceMatchedItem {
  product: Product;
  rowNumbers: number[];
  quantity: number;
  priceUsd: string;
  sellingPriceUsd: string;
  serialNumbers: string[];
  matchBy: "barcode" | "sku" | "name";
}

export interface InitialBalanceMissingItem {
  rowNumbers: number[];
  sku: string;
  barcode: string;
  name: string;
  categoryName: string;
  quantity: number;
  priceUsd: string;
  sellingPriceUsd: string;
  serialNumbers: string[];
}

export interface InitialBalanceRowIssue {
  rowNumber: number;
  identifier: string;
  reason: string;
  rawRow: string[];
}

export interface InitialBalanceParseResult {
  matched: InitialBalanceMatchedItem[];
  missing: InitialBalanceMissingItem[];
  errors: InitialBalanceRowIssue[];
  warnings: string[];
  skippedZeroCount: number;
  totalDataRows: number;
}

interface ColumnMap {
  sku: number;
  barcode: number;
  name: number;
  category: number;
  quantity: number;
  costUsd: number;
  sellingUsd: number;
  serials: number;
  hasHeader: boolean;
}

function normalizeHeader(value: string): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/['`’ʻ]/g, "")
    .replace(/\s+/g, " ");
}

function matchesAny(header: string, patterns: string[]): boolean {
  return patterns.some((p) => header === p || header.includes(p));
}

export function detectColumnMap(firstRow: string[]): ColumnMap {
  const normalized = firstRow.map(normalizeHeader);
  const findIdx = (patterns: string[], exclude: string[] = []): number =>
    normalized.findIndex(
      (h) => h !== "" && matchesAny(h, patterns) && !exclude.some((ex) => h.includes(ex))
    );

  const sku = findIdx(["sku", "artikul", "артикул"]);
  const barcode = findIdx(["shtrix", "barcode", "штрих", "bar kod", "barkod"]);
  const name = findIdx(["tovar nomi", "nomi", "наименование", "название", "product", "name"], [
    "kategoriya",
    "категория",
    "category",
  ]);
  const category = findIdx(["kategoriya", "категория", "category", "guruh", "группа"]);
  const quantity = findIdx([
    "soni",
    "miqdor",
    "qoldiq",
    "остаток",
    "кол-во",
    "количество",
    "qty",
    "quantity",
    "count",
  ]);
  const costUsd = findIdx(
    ["tannarx", "kelish", "kirish narx", "себестоим", "закуп", "cost", "narxi ($)"],
    ["sotuv", "sotilish", "продаж", "sell"]
  );
  const sellingUsd = findIdx(["sotuv", "sotilish", "продаж", "sell", "рознич"]);
  const serials = findIdx(["s/n", "seriya", "serial", "imei", "серийн"]);

  const detectedCount = [sku, barcode, name, quantity, costUsd, sellingUsd, serials].filter(
    (idx) => idx >= 0
  ).length;

  if (detectedCount >= 2) {
    return {
      sku,
      barcode,
      name,
      category,
      quantity,
      costUsd,
      sellingUsd,
      serials,
      hasHeader: true,
    };
  }

  // Fallback to standard template column positions (assume row 1 is header if quantity cell is not numeric)
  const qtyCell = (firstRow[4] ?? "").trim();
  const hasHeader = qtyCell !== "" && Number.isNaN(Number(qtyCell.replace(",", ".")));
  return {
    sku: 0,
    barcode: 1,
    name: 2,
    category: 3,
    quantity: 4,
    costUsd: 5,
    sellingUsd: 6,
    serials: 7,
    hasHeader,
  };
}

function cellAt(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return "";
  return String(row[idx] ?? "").trim();
}

function parseNumericCell(raw: string): { empty: boolean; value: number | null } {
  const cleaned = raw.replace(/\u00A0/g, " ").replace(/\s+/g, "").replace(",", ".");
  if (!cleaned) return { empty: true, value: null };
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return { empty: false, value: null };
  return { empty: false, value: num };
}

function formatMoney2(num: number): string {
  return num.toFixed(2);
}

function parseSerialList(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((s) => normalizeSpreadsheetCode(s))
    .filter(Boolean);
}

export function downloadInitialBalanceTemplate(products: Product[]): void {
  const rows: Array<Array<string | number>> =
    products.length > 0
      ? products.map((p) => [
          p.sku,
          p.barcode || "",
          p.name,
          p.category_name || "Umumiy",
          0,
          Number(p.cost_price_usd || 0),
          Number(p.selling_price_usd || 0),
          "",
        ])
      : [["SKU-1001", "478000000001", "ASUS ROG Mouse", "Aksessuarlar", 10, 25, 35, ""]];

  downloadXlsx("boshlangich-qoldiq-shablon.xlsx", INITIAL_BALANCE_TEMPLATE_HEADERS, rows);
}

export function downloadImportIssuesXlsx(
  errors: InitialBalanceRowIssue[],
  missing: InitialBalanceMissingItem[]
): void {
  const headers = [
    "Qator №",
    "Holat",
    "Artikul (SKU)",
    "Shtrix-kod",
    "Tovar nomi",
    "Soni",
    "Tannarx ($)",
    "Sotuv narxi ($)",
    "Sabab",
  ];
  const rows: Array<Array<string | number>> = [
    ...errors.map((e) => [
      e.rowNumber,
      "Xato",
      e.identifier,
      "",
      "",
      "",
      "",
      "",
      e.reason,
    ]),
    ...missing.map((m) => [
      m.rowNumbers.join(", "),
      "Katalogda topilmadi",
      m.sku,
      m.barcode,
      m.name,
      m.quantity,
      Number(m.priceUsd || 0),
      Number(m.sellingPriceUsd || 0),
      "Katalogda bunday SKU/shtrix-kod/nomli tovar yo'q",
    ]),
  ];
  downloadXlsx("boshlangich-qoldiq-xatolar.xlsx", headers, rows);
}

export function parseInitialBalanceRows(
  matrix: string[][],
  products: Product[]
): InitialBalanceParseResult {
  if (!matrix.length) {
    return {
      matched: [],
      missing: [],
      errors: [],
      warnings: [],
      skippedZeroCount: 0,
      totalDataRows: 0,
    };
  }

  const colMap = detectColumnMap(matrix[0] ?? []);
  const startIdx = colMap.hasHeader ? 1 : 0;

  if (colMap.quantity < 0) {
    return {
      matched: [],
      missing: [],
      errors: [
        {
          rowNumber: 1,
          identifier: "Sarlavha",
          reason: "'Soni' ustuni topilmadi. Shablon XLSX formatidan foydalaning.",
          rawRow: matrix[0] ?? [],
        },
      ],
      warnings: [],
      skippedZeroCount: 0,
      totalDataRows: 0,
    };
  }

  const byBarcode = new Map<string, Product>();
  const bySku = new Map<string, Product>();
  const byNameCount = new Map<string, Product[]>();

  for (const p of products) {
    if (p.barcode) byBarcode.set(normalizeSpreadsheetCode(p.barcode).toLowerCase(), p);
    if (p.sku) bySku.set(normalizeSpreadsheetCode(p.sku).toLowerCase(), p);
    const normName = p.name.trim().toLowerCase();
    if (normName) {
      const list = byNameCount.get(normName) ?? [];
      list.push(p);
      byNameCount.set(normName, list);
    }
  }

  const matchedMap = new Map<number, InitialBalanceMatchedItem>();
  const missingMap = new Map<string, InitialBalanceMissingItem>();
  const errors: InitialBalanceRowIssue[] = [];
  const warnings: string[] = [];
  let skippedZeroCount = 0;
  let totalDataRows = 0;

  for (let i = startIdx; i < matrix.length; i++) {
    const row = matrix[i] ?? [];
    if (!row.some((cell) => String(cell ?? "").trim() !== "")) continue;
    totalDataRows += 1;
    const rowNumber = i + 1;

    const skuRaw = normalizeSpreadsheetCode(cellAt(row, colMap.sku));
    const barcodeRaw = normalizeSpreadsheetCode(cellAt(row, colMap.barcode));
    const nameRaw = cellAt(row, colMap.name).replace(/^'/, "").trim();
    const categoryRaw = cellAt(row, colMap.category).replace(/^'/, "").trim() || "Umumiy";
    const qtyRaw = cellAt(row, colMap.quantity);
    const costRaw = cellAt(row, colMap.costUsd);
    const sellRaw = cellAt(row, colMap.sellingUsd);
    const serialsRaw = cellAt(row, colMap.serials);
    const identifier = barcodeRaw || skuRaw || nameRaw || `Qator #${rowNumber}`;

    // Quantity parsing
    const qtyParsed = parseNumericCell(qtyRaw);
    if (qtyParsed.empty || qtyParsed.value === 0) {
      skippedZeroCount += 1;
      continue;
    }
    if (qtyParsed.value === null || !Number.isInteger(qtyParsed.value) || qtyParsed.value < 0) {
      errors.push({
        rowNumber,
        identifier,
        reason: `Soni noto'g'ri ("${qtyRaw}"). Musbat butun son bo'lishi kerak.`,
        rawRow: row,
      });
      continue;
    }
    const quantity = qtyParsed.value;

    // Price parsing
    const costParsed = parseNumericCell(costRaw);
    if (!costParsed.empty && (costParsed.value === null || costParsed.value < 0)) {
      errors.push({
        rowNumber,
        identifier,
        reason: `Tannarx ($) noto'g'ri ("${costRaw}"). Manfiy bo'lmagan son bo'lishi kerak.`,
        rawRow: row,
      });
      continue;
    }

    const sellParsed = parseNumericCell(sellRaw);
    if (!sellParsed.empty && (sellParsed.value === null || sellParsed.value < 0)) {
      errors.push({
        rowNumber,
        identifier,
        reason: `Sotuv narxi ($) noto'g'ri ("${sellRaw}"). Manfiy bo'lmagan son bo'lishi kerak.`,
        rawRow: row,
      });
      continue;
    }

    if (!barcodeRaw && !skuRaw && !nameRaw) {
      errors.push({
        rowNumber,
        identifier,
        reason: "Tovarni aniqlash uchun Shtrix-kod, Artikul (SKU) yoki Nomi kiritilishi shart.",
        rawRow: row,
      });
      continue;
    }

    // Match against existing catalog
    let product: Product | undefined;
    let matchBy: "barcode" | "sku" | "name" = "barcode";
    if (barcodeRaw) {
      product = byBarcode.get(barcodeRaw.toLowerCase());
      matchBy = "barcode";
    }
    if (!product && skuRaw) {
      product = bySku.get(skuRaw.toLowerCase());
      matchBy = "sku";
    }
    if (!product && nameRaw) {
      const candidates = byNameCount.get(nameRaw.toLowerCase()) ?? [];
      if (candidates.length === 1) {
        product = candidates[0];
        matchBy = "name";
      } else if (candidates.length > 1) {
        errors.push({
          rowNumber,
          identifier,
          reason: `"${nameRaw}" nomli tovar katalogda bir nechta (${candidates.length} ta). SKU yoki Shtrix-kod kiriting.`,
          rawRow: row,
        });
        continue;
      }
    }

    const serials = parseSerialList(serialsRaw);

    if (product) {
      const priceUsd =
        !costParsed.empty && costParsed.value !== null
          ? formatMoney2(costParsed.value)
          : product.cost_price_usd ?? "0.00";
      const sellingPriceUsd =
        !sellParsed.empty && sellParsed.value !== null
          ? formatMoney2(sellParsed.value)
          : product.selling_price_usd ?? "0.00";

      const existing = matchedMap.get(product.id);
      if (existing) {
        if (
          (!costParsed.empty && existing.priceUsd !== priceUsd) ||
          (!sellParsed.empty && existing.sellingPriceUsd !== sellingPriceUsd)
        ) {
          warnings.push(
            `"${product.name}" (${product.sku}) faylda bir necha qatorda har xil narx bilan kelgan — oxirgi narx olindi.`
          );
        }
        existing.quantity += quantity;
        existing.rowNumbers.push(rowNumber);
        if (!costParsed.empty) existing.priceUsd = priceUsd;
        if (!sellParsed.empty) existing.sellingPriceUsd = sellingPriceUsd;
        existing.serialNumbers = [...existing.serialNumbers, ...serials];
      } else {
        matchedMap.set(product.id, {
          product,
          rowNumbers: [rowNumber],
          quantity,
          priceUsd,
          sellingPriceUsd,
          serialNumbers: serials,
          matchBy,
        });
      }
    } else {
      if (!nameRaw) {
        errors.push({
          rowNumber,
          identifier,
          reason: `Katalogda "${identifier}" topilmadi va yangi tovar yaratish uchun Tovar nomi bo'sh.`,
          rawRow: row,
        });
        continue;
      }
      const key = `${barcodeRaw.toLowerCase()}|${skuRaw.toLowerCase()}|${nameRaw.toLowerCase()}`;
      const priceUsd =
        !costParsed.empty && costParsed.value !== null ? formatMoney2(costParsed.value) : "0.00";
      const sellingPriceUsd =
        !sellParsed.empty && sellParsed.value !== null ? formatMoney2(sellParsed.value) : "0.00";

      const existingMissing = missingMap.get(key);
      if (existingMissing) {
        existingMissing.quantity += quantity;
        existingMissing.rowNumbers.push(rowNumber);
        if (!costParsed.empty) existingMissing.priceUsd = priceUsd;
        if (!sellParsed.empty) existingMissing.sellingPriceUsd = sellingPriceUsd;
        existingMissing.serialNumbers = [...existingMissing.serialNumbers, ...serials];
      } else {
        missingMap.set(key, {
          rowNumbers: [rowNumber],
          sku: skuRaw,
          barcode: barcodeRaw,
          name: nameRaw,
          categoryName: categoryRaw,
          quantity,
          priceUsd,
          sellingPriceUsd,
          serialNumbers: serials,
        });
      }
    }
  }

  // Post-aggregation validations (duplicates & S/N counts)
  const matched = Array.from(matchedMap.values());
  let mergedDuplicatesCount = 0;
  for (const item of matched) {
    if (item.rowNumbers.length > 1) {
      mergedDuplicatesCount += 1;
    }
    if (item.product.has_serial_number && item.serialNumbers.length > 0) {
      const uniqueSerials = new Set(item.serialNumbers);
      if (uniqueSerials.size !== item.serialNumbers.length) {
        warnings.push(
          `"${item.product.name}" uchun takroriy seriya raqamlari mavjud — tasdiqlashdan oldin tekshiring.`
        );
      }
      if (item.serialNumbers.length !== item.quantity) {
        warnings.push(
          `"${item.product.name}" uchun kiritilgan S/N soni (${item.serialNumbers.length}) tovar soniga (${item.quantity}) teng emas.`
        );
      }
    }
  }

  if (mergedDuplicatesCount > 0) {
    warnings.unshift(
      `${mergedDuplicatesCount} ta tovar faylda bir necha qatorda uchragani uchun sonlari birlashtirildi.`
    );
  }

  return {
    matched,
    missing: Array.from(missingMap.values()),
    errors,
    warnings,
    skippedZeroCount,
    totalDataRows,
  };
}
