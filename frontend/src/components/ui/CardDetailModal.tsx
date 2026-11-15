import React from "react";
import { Download } from "lucide-react";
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
  if (!detail) return null;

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

        <div
          tabIndex={0}
          role="region"
          aria-label={detail.title}
          className="max-h-[60vh] overflow-auto rounded border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
        >
          <table aria-label={detail.title} className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-slate-100 text-[11px] font-semibold uppercase text-slate-700">
              <tr>
                {detail.headers.map((h) => (
                  <th key={h} scope="col" className="border-b border-r border-slate-200 px-2.5 py-2 last:border-r-0">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detail.rows.length === 0 ? (
                <tr>
                  <td colSpan={detail.headers.length} className="px-3 py-6 text-center text-slate-500">
                    Tafsilotlar mavjud emas
                  </td>
                </tr>
              ) : (
                detail.rows.map((r, i) => (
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
