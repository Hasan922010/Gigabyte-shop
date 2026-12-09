import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download } from "lucide-react";
import { compareSortValues, type SortDir } from "../DataGrid";
import { Modal } from "./Modal";
import { downloadXlsx } from "../../utils/xlsx";

export interface CardDetailData {
  title: string;
  subtitle?: string;
  filename?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

interface CardDetailModalProps {
  detail: CardDetailData | null;
  onClose: () => void;
}

export const CardDetailModal: React.FC<CardDetailModalProps> = ({ detail, onClose }) => {
  const [sort, setSort] = useState<{ idx: number; dir: SortDir } | null>(null);

  useEffect(() => {
    setSort(null);
  }, [detail]);

  const sortedRows = useMemo(() => {
    if (!detail) return [];
    if (!sort) return detail.rows;
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...detail.rows].sort(
      (a, b) => compareSortValues(a[sort.idx], b[sort.idx]) * factor
    );
  }, [detail, sort]);

  if (!detail) return null;

  const toggleSort = (idx: number) => {
    setSort((prev) => {
      if (!prev || prev.idx !== idx) return { idx, dir: "asc" };
      if (prev.dir === "asc") return { idx, dir: "desc" };
      return null;
    });
  };

  return (
    <Modal onClose={onClose} title={detail.title} maxWidthClass="max-w-3xl">
      <div className="space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {detail.subtitle ? (
            <p className="text-slate-600">{detail.subtitle}</p>
          ) : (
            <span />
          )}
          {detail.rows.length > 0 && (
            <button
              type="button"
              onClick={() =>
                downloadXlsx(detail.filename ?? "tafsilot.xlsx", detail.headers, detail.rows)
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> XLSX yuklab olish
            </button>
          )}
        </div>

        {/* Mobile Card View */}
        <div className="space-y-2 md:hidden">
          {sortedRows.length === 0 ? (
            <p className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-6 text-center text-slate-500">
              Tafsilotlar mavjud emas
            </p>
          ) : (
            sortedRows.map((r, i) => (
              <div
                key={i}
                className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[13px] font-bold text-slate-900">
                    {typeof r[0] === "number" ? r[0].toLocaleString("ru-RU") : r[0]}
                  </span>
                  {r.length > 1 && (
                    <span className="shrink-0 font-mono text-xs font-bold text-[#1E40AF]">
                      {typeof r[r.length - 1] === "number"
                        ? (r[r.length - 1] as number).toLocaleString("ru-RU")
                        : r[r.length - 1]}
                    </span>
                  )}
                </div>
                {r.length > 2 && (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-200/70 pt-1.5">
                    {r.slice(1, -1).map((cell, idx) => (
                      <div key={idx} className="min-w-0">
                        <p className="truncate text-[10px] text-slate-600">
                          {detail.headers[idx + 1]}
                        </p>
                        <p
                          className={`truncate text-xs font-medium text-slate-800 ${
                            typeof cell === "number" ? "font-mono tabular-nums" : ""
                          }`}
                        >
                          {typeof cell === "number" ? cell.toLocaleString("ru-RU") : cell}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Desktop Table View */}
        <div
          tabIndex={0}
          role="region"
          aria-label={detail.title}
          className="hidden max-h-[60vh] overflow-auto rounded border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E40AF] md:block"
        >
          <table aria-label={detail.title} className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
              <tr>
                {detail.headers.map((h, idx) => {
                  const activeDir = sort?.idx === idx ? sort.dir : null;
                  return (
                    <th
                      key={h}
                      scope="col"
                      aria-sort={
                        activeDir === "asc"
                          ? "ascending"
                          : activeDir === "desc"
                            ? "descending"
                            : "none"
                      }
                      className="border-b border-r border-slate-200 px-2.5 py-2 last:border-r-0"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(idx)}
                        className="inline-flex w-full items-center justify-between gap-1 font-semibold uppercase hover:text-[#1E40AF]"
                      >
                        <span>{h}</span>
                        {activeDir === "asc" ? (
                          <ArrowUp className="h-3 w-3 shrink-0 text-[#1E40AF]" aria-hidden="true" />
                        ) : activeDir === "desc" ? (
                          <ArrowDown className="h-3 w-3 shrink-0 text-[#1E40AF]" aria-hidden="true" />
                        ) : (
                          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-40" aria-hidden="true" />
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={detail.headers.length} className="px-3 py-6 text-center text-slate-500">
                    Tafsilotlar mavjud emas
                  </td>
                </tr>
              ) : (
                sortedRows.map((r, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50">
                    {r.map((cell, j) => (
                      <td
                        key={j}
                        className={`border-r border-slate-100 px-2.5 py-1.5 last:border-r-0 ${
                          typeof cell === "number" ? "text-right font-mono tabular-nums" : ""
                        }`}
                      >
                        {typeof cell === "number" ? cell.toLocaleString("ru-RU") : cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
};
