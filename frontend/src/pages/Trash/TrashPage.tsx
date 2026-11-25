import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Search, Trash2 } from "lucide-react";
import { trashApi } from "../../api/endpoints";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Button } from "../../components/ui/primitives";
import { toast } from "../../store/useToastStore";
import type { TrashItem } from "../../types";
import { formatDateTime } from "../../utils/format";

const ENTITY_OPTIONS = [
  { value: "", label: "Barcha turlar" },
  { value: "product", label: "Tovarlar" },
  { value: "category", label: "Kategoriyalar" },
  { value: "warehouse_document", label: "Ombor hujjatlari" },
  { value: "warehouse", label: "Omborlar" },
  { value: "customer", label: "Mijozlar" },
  { value: "supplier", label: "Ta'minotchilar" },
  { value: "user", label: "Xodimlar" },
];

export const TrashPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [entityType, setEntityType] = useState("");
  const [search, setSearch] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<TrashItem | null>(null);
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["trash", entityType, search],
    queryFn: () => trashApi.list({ entity_type: entityType || undefined, search: search || undefined }),
  });

  const restoreMutation = useMutation({
    mutationFn: (item: TrashItem) => trashApi.restore(item.entity_type, item.id),
    onSuccess: (res) => {
      queryClient.invalidateQueries();
      toast.success(res.detail);
    },
    onError: () => toast.error("Tiklashda xatolik yuz berdi."),
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: (item: TrashItem) => trashApi.permanentDelete(item.entity_type, item.id),
    onSuccess: (res) => {
      setConfirmTarget(null);
      queryClient.invalidateQueries({ queryKey: ["trash"] });
      toast.success(res.detail);
    },
    onError: (err: unknown) => {
      setConfirmTarget(null);
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        "Butunlay o'chirishda xatolik yuz berdi.";
      toast.error(msg);
    },
  });

  const emptyTrashMutation = useMutation({
    mutationFn: () => trashApi.empty(),
    onSuccess: (res) => {
      setConfirmEmptyOpen(false);
      queryClient.invalidateQueries({ queryKey: ["trash"] });
      toast.success(res.detail);
    },
    onError: () => {
      setConfirmEmptyOpen(false);
      toast.error("Karzinani tozalashda xatolik yuz berdi.");
    },
  });

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Trash2 className="h-4 w-4 text-slate-600" />
            <span>Karzina</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
              {items.length}
            </span>
          </h2>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Qidirish..."
              aria-label="Karzinadan qidirish"
              className="w-48 rounded border border-slate-300 py-1 pl-7 pr-2 text-xs focus:border-[#1E40AF] focus:outline-none"
            />
          </div>
          <select
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            aria-label="Obyekt turi bo'yicha filtrlash"
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {items.length > 0 && (
          <Button
            variant="danger"
            onClick={() => setConfirmEmptyOpen(true)}
            disabled={emptyTrashMutation.isPending}
          >
            Karzinani tozalash
          </Button>
        )}
      </div>

      {/* Content */}
      <div className="overflow-hidden rounded border border-slate-300 bg-white">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-slate-500">Yuklanmoqda...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            Karzina bo&apos;sh. O&apos;chirilgan ma&apos;lumotlar bu yerda vaqtincha saqlanadi.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2 font-semibold">Turi</th>
                  <th className="px-3 py-2 font-semibold">Ma&apos;lumot</th>
                  <th className="px-3 py-2 font-semibold">O&apos;chirilgan vaqt</th>
                  <th className="px-3 py-2 font-semibold">O&apos;chirgan</th>
                  <th className="px-3 py-2 text-right font-semibold">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item) => (
                  <tr key={`${item.entity_type}-${item.id}`} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {item.entity_label}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-slate-900">{item.title}</div>
                      {item.subtitle && <div className="text-[11px] text-slate-500">{item.subtitle}</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                      {item.deleted_at ? formatDateTime(item.deleted_at) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                      {item.deleted_by_name || "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          onClick={() => restoreMutation.mutate(item)}
                          disabled={restoreMutation.isPending}
                          className="inline-flex items-center gap-1"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Tiklash</span>
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => setConfirmTarget(item)}
                          disabled={permanentDeleteMutation.isPending}
                        >
                          Butunlay o&apos;chirish
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirmTarget)}
        title="Butunlay o'chirish"
        message={
          confirmTarget
            ? `"${confirmTarget.title}" (${confirmTarget.entity_label}) butunlay o'chiriladi va tiklab bo'lmaydi. Davom etasizmi?`
            : ""
        }
        confirmText="Ha, butunlay o'chirish"
        isPending={permanentDeleteMutation.isPending}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => confirmTarget && permanentDeleteMutation.mutate(confirmTarget)}
      />

      <ConfirmModal
        open={confirmEmptyOpen}
        title="Karzinani tozalash"
        message="Karzinadagi barcha o'chirilgan ma'lumotlar butunlay o'chiriladi (savdo yoki hujjatlarga bog'langan yozuvlar saqlab qolinadi). Davom etasizmi?"
        confirmText="Ha, tozalash"
        isPending={emptyTrashMutation.isPending}
        onCancel={() => setConfirmEmptyOpen(false)}
        onConfirm={() => emptyTrashMutation.mutate()}
      />
    </div>
  );
};
