import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

export type SortDir = "asc" | "desc";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  sortValue?: (row: T) => string | number | null | undefined;
  render: (row: T) => React.ReactNode;
}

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

  return (
    <div className="overflow-hidden rounded-md border border-slate-300 bg-white shadow-xs">
      {/* Mobile Card List */}
      <div className="divide-y divide-slate-200 md:hidden">
        {isLoading ? (
          <p className="px-3 py-8 text-center text-xs text-slate-600">Yuklanmoqda...</p>
        ) : visibleRows.length === 0 ? (
          <p className="px-3 py-8 text-center text-xs text-slate-600">{emptyText}</p>
        ) : (
          visibleRows.map((row, idx) => {
            const isSelected = idx === selectedIdx;
            return (
              <div
                key={getRowKey(row)}
                onClick={() => {
                  setSelectedIdx(idx);
                  onRowActivate?.(row);
                }}
                className={`space-y-1.5 p-3 text-xs ${
                  isSelected ? "bg-blue-50/80" : "bg-white active:bg-slate-50"
                }`}
              >
                {columns.map((col) => (
                  <div key={col.key} className="flex items-start justify-between gap-3">
                    <span className="shrink-0 text-[11px] font-medium text-slate-500">
                      {typeof col.header === "string" ? `${col.header}:` : "Tanlash:"}
                    </span>
                    <div className="min-w-0 text-right font-medium text-slate-900">
                      {col.render(row)}
                    </div>
                  </div>
                ))}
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
          <span>Jami: {sortedRows.length} ta yozuv</span>
          <div className="flex items-center gap-2">
            <select
              aria-label="Sahifadagi qatorlar soni"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={0}>Barchasi</option>
            </select>
            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium hover:bg-slate-100 disabled:opacity-40"
                >
                  Oldingi
                </button>
                <span className="px-1 font-mono">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-slate-300 bg-white px-2 py-0.5 font-medium hover:bg-slate-100 disabled:opacity-40"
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
