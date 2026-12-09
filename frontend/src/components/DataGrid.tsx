import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type SortDir = "asc" | "desc";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  sortValue?: (row: T) => string | number | null | undefined;
  mobileHidden?: boolean;
  render: (row: T) => React.ReactNode;
}

const PRIMARY_COL_RE =
  /^(name|full_name|product_name|doc_number|num|receipt_number|receipt|title|username|product|customer|supplier)$/i;

function extractNodeText(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join(" ");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
}

function parseSortableNumber(raw: string): number | null {
  const cleaned = raw
    .replace(/\u00a0/g, " ")
    .replace(/so'm|uzs|\$|%|dona|oy/gi, "")
    .replace(/\s+/g, "")
    .replace(",", ".");
  if (!cleaned || !/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function compareSortValues(
  a: string | number | null | undefined,
  b: string | number | null | undefined
): number {
  const sa = String(a ?? "").trim();
  const sb = String(b ?? "").trim();
  if (typeof a === "number" && typeof b === "number") return a - b;
  const na = typeof a === "number" ? a : parseSortableNumber(sa);
  const nb = typeof b === "number" ? b : parseSortableNumber(sb);
  if (na !== null && nb !== null) return na - nb;
  return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: "base" });
}

interface DataGridProps<T> {
  rows: T[];
  columns: Column<T>[];
  getRowKey: (row: T) => string | number;
  onRowActivate?: (row: T) => void;
  isLoading?: boolean;
  emptyText?: string;
  ariaLabel?: string;
}

export function DataGrid<T>({
  rows,
  columns,
  getRowKey,
  onRowActivate,
  isLoading = false,
  emptyText = "Ma'lumot topilmadi",
  ariaLabel = "Ma'lumotlar jadvali",
}: DataGridProps<T>) {
  const gridId = useId();
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [sort, setSort] = useState<{ key: string; dir: SortDir } | null>(null);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return rows;
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((ra, rb) => {
      const va = col.sortValue ? col.sortValue(ra) : extractNodeText(col.render(ra));
      const vb = col.sortValue ? col.sortValue(rb) : extractNodeText(col.render(rb));
      return compareSortValues(va, vb) * factor;
    });
  }, [rows, columns, sort]);

  const totalPages = pageSize <= 0 ? 1 : Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleRows = useMemo(() => {
    if (pageSize <= 0) return sortedRows;
    const start = (currentPage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, currentPage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [rows.length, sort]);

  const toggleSort = (key: string) => {
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: "asc" };
      if (prev.dir === "asc") return { key, dir: "desc" };
      return null;
    });
  };

  useEffect(() => {
    if (selectedIdx >= visibleRows.length && visibleRows.length > 0) {
      setSelectedIdx(visibleRows.length - 1);
    }
  }, [visibleRows.length, selectedIdx]);

  useEffect(() => {
    rowRefs.current[selectedIdx]?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!visibleRows.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(visibleRows.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && onRowActivate && visibleRows[selectedIdx]) {
      e.preventDefault();
      onRowActivate(visibleRows[selectedIdx]);
    }
  };

  const sortableColumns = useMemo(
    () => columns.filter((c) => (c.sortable ?? (c.key !== "actions" && c.key !== "action")) && typeof c.header === "string"),
    [columns]
  );

  const mobileLayout = useMemo(() => {
    const selectCol = columns.find((c) => c.key === "select") ?? null;
    const actionCol = columns.find((c) => c.key === "actions" || c.key === "action") ?? null;
    const dataCols = columns.filter(
      (c) => c !== selectCol && c !== actionCol && !c.mobileHidden
    );
    const primaryCol =
      dataCols.find((c) => PRIMARY_COL_RE.test(c.key)) ?? dataCols[0] ?? null;
    const rightCols = dataCols.filter((c) => c !== primaryCol && c.align === "right");
    const highlightCol = rightCols.length > 0 ? rightCols[rightCols.length - 1] : null;
    const metaCols = dataCols.filter((c) => c !== primaryCol && c !== highlightCol);
    return { selectCol, actionCol, primaryCol, highlightCol, metaCols };
  }, [columns]);

  return (
    <div className="md:overflow-hidden md:rounded-md md:border md:border-slate-300 md:bg-white md:shadow-xs">
      {/* Mobile Native Card List */}
      <div className="space-y-2.5 md:hidden">
        {!isLoading && sortedRows.length > 0 && sortableColumns.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-0.5 text-xs">
            <span className="font-medium text-slate-500">Jami: {sortedRows.length} ta</span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Saralash maydoni"
                value={sort?.key ?? ""}
                onChange={(e) => {
                  const key = e.target.value;
                  setSort(key ? { key, dir: sort?.dir ?? "asc" } : null);
                }}
                className="compact-control rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                <option value="">Saralash</option>
                {sortableColumns.map((col) => (
                  <option key={col.key} value={col.key}>
                    {String(col.header)}
                  </option>
                ))}
              </select>
              {sort && (
                <button
                  type="button"
                  aria-label="Saralash yo'nalishini almashtirish"
                  onClick={() =>
                    setSort((prev) => (prev ? { ...prev, dir: prev.dir === "asc" ? "desc" : "asc" } : null))
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#1E40AF] active:scale-95"
                >
                  {sort.dir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                </button>
              )}
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-500">
            Yuklanmoqda...
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-xs text-slate-500">
            {emptyText}
          </div>
        ) : (
          visibleRows.map((row, idx) => {
            const isSelected = idx === selectedIdx;
            const { selectCol, actionCol, primaryCol, highlightCol, metaCols } = mobileLayout;
            return (
              <div
                key={getRowKey(row)}
                onClick={() => {
                  setSelectedIdx(idx);
                  onRowActivate?.(row);
                }}
                className={`rounded-2xl border p-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors ${
                  isSelected && onRowActivate
                    ? "border-[#1E40AF]/40 bg-blue-50/40"
                    : "border-slate-200 bg-white active:bg-slate-50"
                }`}
              >
                {/* Card Header: Select + Primary Title + Highlight Metric */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {selectCol && (
                      <div className="pt-0.5 [&_input]:h-4 [&_input]:w-4">
                        {selectCol.render(row)}
                      </div>
                    )}
                    {primaryCol && (
                      <div className="min-w-0 flex-1 text-[13px] font-bold leading-snug text-slate-900">
                        {primaryCol.render(row)}
                      </div>
                    )}
                  </div>
                  {highlightCol && (
                    <div className="shrink-0 text-right">
                      {typeof highlightCol.header === "string" && (
                        <p className="text-[10px] font-medium text-slate-400">{highlightCol.header}</p>
                      )}
                      <div className="font-mono text-[13px] font-bold text-[#1E40AF]">
                        {highlightCol.render(row)}
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Metadata Grid */}
                {metaCols.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-100 pt-2.5">
                    {metaCols.map((col) => (
                      <div key={col.key} className="min-w-0">
                        <p className="truncate text-[10px] font-medium text-slate-400">
                          {typeof col.header === "string" ? col.header : ""}
                        </p>
                        <div
                          className={`mt-0.5 break-words text-xs font-medium text-slate-800 ${
                            col.align === "right" ? "font-mono tabular-nums" : ""
                          }`}
                        >
                          {col.render(row)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Card Action Bar */}
                {actionCol && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2.5 flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 pt-2.5 [&_button]:min-h-9 [&_button]:min-w-9 [&_button]:rounded-xl [&_button]:px-2.5"
                  >
                    {actionCol.render(row)}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto md:block">
      <table
        tabIndex={0}
        role="grid"
        aria-label={ariaLabel}
        aria-activedescendant={visibleRows.length > 0 ? `${gridId}-row-${selectedIdx}` : undefined}
        onKeyDown={handleKeyDown}
        className="w-full border-collapse text-left text-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
      >
        <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
          <tr>
            {columns.map((col) => {
              const isSortable = col.sortable ?? col.key !== "actions";
              const activeDir = sort?.key === col.key ? sort.dir : null;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={
                    activeDir === "asc" ? "ascending" : activeDir === "desc" ? "descending" : "none"
                  }
                  className={`border-b border-r border-slate-200 px-3 py-2 last:border-r-0 ${
                    col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : ""
                  }`}
                >
                  {isSortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={`inline-flex w-full items-center gap-1 font-semibold uppercase hover:text-[#1E40AF] ${
                        col.align === "right"
                          ? "justify-end"
                          : col.align === "center"
                            ? "justify-center"
                            : "justify-between"
                      }`}
                    >
                      <span>{col.header}</span>
                      {activeDir === "asc" ? (
                        <ArrowUp className="h-3 w-3 shrink-0 text-[#1E40AF]" aria-hidden="true" />
                      ) : activeDir === "desc" ? (
                        <ArrowDown className="h-3 w-3 shrink-0 text-[#1E40AF]" aria-hidden="true" />
                      ) : (
                        <ArrowUpDown className="h-3 w-3 shrink-0 opacity-40" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-8 text-center text-slate-600">
                Yuklanmoqda...
              </td>
            </tr>
          ) : visibleRows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-8 text-center text-slate-600">
                {emptyText}
              </td>
            </tr>
          ) : (
            visibleRows.map((row, idx) => {
              const isSelected = idx === selectedIdx;
              return (
                <tr
                  key={getRowKey(row)}
                  id={`${gridId}-row-${idx}`}
                  aria-selected={isSelected}
                  ref={(el) => {
                    rowRefs.current[idx] = el;
                  }}
                  onClick={() => setSelectedIdx(idx)}
                  onDoubleClick={() => onRowActivate?.(row)}
                  className={`cursor-pointer border-b border-slate-100 transition-colors last:border-b-0 ${
                    isSelected ? "bg-blue-50/80" : "hover:bg-slate-50"
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`border-r border-slate-100 px-3 py-2 last:border-r-0 ${
                        col.align === "right" ? "text-right font-mono tabular-nums" : col.align === "center" ? "text-center" : ""
                      }`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
      </div>
      {!isLoading && sortedRows.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 md:mt-0 md:rounded-none md:border-0 md:border-t md:bg-slate-50 md:py-1.5 md:text-[11px]">
          <span>Jami: {sortedRows.length} ta</span>
          <div className="flex items-center gap-2">
            <select
              aria-label="Sahifadagi qatorlar soni"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="compact-control rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-xs md:rounded md:border-slate-300 md:bg-white md:px-1.5 md:py-0.5 md:text-[11px]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={0}>Barchasi</option>
            </select>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-8 rounded-xl border border-slate-200 bg-white px-2.5 py-1 font-semibold hover:bg-slate-100 disabled:opacity-40 md:min-h-0 md:rounded md:border-slate-300 md:px-2 md:py-0.5 md:font-medium"
                >
                  Oldingi
                </button>
                <span className="px-1 font-mono font-semibold">
                  {currentPage}/{totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-8 rounded-xl border border-slate-200 bg-white px-2.5 py-1 font-semibold hover:bg-slate-100 disabled:opacity-40 md:min-h-0 md:rounded md:border-slate-300 md:px-2 md:py-0.5 md:font-medium"
                >
                  Keyingi
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
