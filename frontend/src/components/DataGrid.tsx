import React, { useEffect, useId, useRef, useState } from "react";

export interface Column<T> {
  key: string;
  header: string;
  align?: "left" | "right" | "center";
  render: (row: T) => React.ReactNode;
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
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);

  useEffect(() => {
    if (selectedIdx >= rows.length && rows.length > 0) {
      setSelectedIdx(rows.length - 1);
    }
  }, [rows.length, selectedIdx]);

  useEffect(() => {
    rowRefs.current[selectedIdx]?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!rows.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(rows.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && onRowActivate && rows[selectedIdx]) {
      e.preventDefault();
      onRowActivate(rows[selectedIdx]);
    }
  };

  return (
    <div className="overflow-x-auto rounded-md border border-slate-300 bg-white shadow-xs">
      <table
        tabIndex={0}
        role="grid"
        aria-label={ariaLabel}
        aria-activedescendant={rows.length > 0 ? `${gridId}-row-${selectedIdx}` : undefined}
        onKeyDown={handleKeyDown}
        className="w-full border-collapse text-left text-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
      >
        <thead className="sticky top-0 z-10 bg-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`border-b border-r border-slate-200 px-3 py-2 last:border-r-0 ${
                  col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : ""
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-8 text-center text-slate-600">
                Yuklanmoqda...
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="px-3 py-8 text-center text-slate-600">
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => {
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
                    isSelected ? "bg-amber-50/90" : "hover:bg-slate-50"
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
  );
}
