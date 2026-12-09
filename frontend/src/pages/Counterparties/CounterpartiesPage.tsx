import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, MessageCircle, Pencil, Phone, Plus, Trash2 } from "lucide-react";
import { salesApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Modal } from "../../components/ui/Modal";
import { NumericInput } from "../../components/ui/NumericInput";
import { useAppStore } from "../../store/useAppStore";
import { toast } from "../../store/useToastStore";
import type { CounterpartyHistoryItem, Customer, Supplier } from "../../types";
import { formatDateTime, formatUsd, formatUzs } from "../../utils/format";
import { DOC_STATUS_LABELS, HISTORY_KIND_LABELS, translateLabel } from "../../utils/labels";

type Tab = "customers" | "suppliers";

export const CounterpartiesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const user = useAppStore((s) => s.user);
  const isAdmin = Boolean(user?.is_superuser || user?.role === "ADMIN");
  const canViewCustomers = Boolean(isAdmin || user?.role === "CASHIER");
  const [tab, setTab] = useState<Tab>(canViewCustomers ? "customers" : "suppliers");
  const [search, setSearch] = useState("");

  // Shared create/edit modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | Supplier | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");

  // Settlement modal
  const [settling, setSettling] = useState<Customer | Supplier | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Customer | Supplier | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | Supplier | null>(null);
  const [direction, setDirection] = useState<"PAY" | "ACCRUE">("PAY");
  const [payMethod, setPayMethod] = useState<"CASH" | "CARD" | "TRANSFER">("CASH");
  const [amountUzs, setAmountUzs] = useState("0");
  const [amountUsd, setAmountUsd] = useState("0");

  const effectiveTab: Tab = canViewCustomers ? tab : "suppliers";

  const { data: customers = [], isLoading: custLoading } = useQuery({
    queryKey: ["customers", search],
    queryFn: () => salesApi.customers(search),
    enabled: canViewCustomers && effectiveTab === "customers",
  });

  const { data: suppliers = [], isLoading: supLoading } = useQuery({
    queryKey: ["suppliers", search],
    queryFn: () => salesApi.suppliers(search),
    enabled: effectiveTab === "suppliers",
  });

  const isCustomers = effectiveTab === "customers";
  const rows = isCustomers ? customers : suppliers;
  const isLoading = isCustomers ? custLoading : supLoading;

  const { data: cpHistory = [], isLoading: cpHistoryLoading, isError: cpHistoryError } = useQuery({
    queryKey: ["counterparty-history", effectiveTab, historyTarget?.id],
    queryFn: () =>
      isCustomers
        ? salesApi.customerHistory(historyTarget!.id)
        : salesApi.supplierHistory(historyTarget!.id),
    enabled: Boolean(historyTarget),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = { full_name: fullName, phone };
      if (isCustomers) {
        return editing
          ? salesApi.updateCustomer(editing.id, payload)
          : salesApi.createCustomer(payload);
      }
      return editing
        ? salesApi.updateSupplier(editing.id, payload)
        : salesApi.createSupplier(payload);
    },
    onSuccess: () => {
      setFormOpen(false);
      queryClient.invalidateQueries({ queryKey: [effectiveTab] });
      toast.success("Saqlandi");
    },
    onError: () => toast.error("Saqlashda xatolik"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) =>
      isCustomers ? salesApi.deleteCustomer(id) : salesApi.deleteSupplier(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [effectiveTab] });
      toast.success("O'chirildi");
    },
    onError: () => toast.error("O'chirib bo'lmadi (bog'liq yozuvlar mavjud)"),
  });

  const settleMutation = useMutation({
    mutationFn: () => {
      if (!settling) throw new Error("Tanlanmagan");
      if (isCustomers) {
        return salesApi.payDebt(settling.id, amountUzs, payMethod);
      }
      return salesApi.settleSupplier(settling.id, {
        direction,
        amount_uzs: amountUzs || "0",
        amount_usd: amountUsd || "0",
      });
    },
    onSuccess: () => {
      setSettling(null);
      queryClient.invalidateQueries({ queryKey: [effectiveTab] });
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
      toast.success("Hisob-kitob yangilandi");
    },
    onError: () => toast.error("Summa noto'g'ri yoki ochiq smena yo'q"),
  });

  const openForm = (row?: Customer | Supplier) => {
    setEditing(row ?? null);
    setFullName(row?.full_name ?? "");
    setPhone(row?.phone ?? "");
    setFormOpen(true);
  };

  const openSettle = (row: Customer | Supplier) => {
    setSettling(row);
    setDirection("PAY");
    setPayMethod("CASH");
    setAmountUzs(isCustomers ? row.debt_uzs : "0");
    setAmountUsd("0");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:items-center md:justify-between">
        {canViewCustomers ? (
          <div className="grid w-full grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1 text-xs md:flex md:w-auto md:rounded md:border-slate-300">
            <button
              type="button"
              onClick={() => setTab("customers")}
              className={`rounded-lg px-3 py-2 font-semibold md:rounded md:py-1 ${
                isCustomers ? "bg-[#1E40AF] text-white" : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              Mijozlar
            </button>
            <button
              type="button"
              onClick={() => setTab("suppliers")}
              className={`rounded-lg px-3 py-2 font-semibold md:rounded md:py-1 ${
                !isCustomers ? "bg-[#1E40AF] text-white" : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              Ta&apos;minotchilar
            </button>
          </div>
        ) : (
          <h2 className="hidden text-base font-bold text-slate-900 md:block">Ta&apos;minotchilar</h2>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Ism yoki telefon..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:w-56 md:rounded md:px-2.5 md:py-1"
          />
          <button
            type="button"
            onClick={() => openForm()}
            className="flex w-full shrink-0 items-center justify-center gap-1 rounded-xl bg-[#1E40AF] px-3 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 sm:w-auto md:rounded md:py-1.5"
          >
            <Plus className="h-3.5 w-3.5" />
            {isCustomers ? "Yangi mijoz" : "Yangi ta'minotchi"}
          </button>
        </div>
      </div>

      <DataGrid<Customer>
        rows={rows}
        getRowKey={(r) => r.id}
        isLoading={isLoading}
        emptyText={isCustomers ? "Mijozlar topilmadi" : "Ta'minotchilar topilmadi"}
        columns={[
          { key: "full_name", header: "F.I.O / Tashkilot", render: (r) => r.full_name },
          {
            key: "phone",
            header: "Telefon",
            render: (r) => {
              const digits = r.phone.replace(/\D/g, "");
              return (
                <div className="flex items-center gap-1.5">
                  <span className="font-mono">{r.phone || "—"}</span>
                  {digits.length >= 7 && (
                    <>
                      <a
                        href={`tel:+${digits}`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`${r.full_name} ga qo'ng'iroq qilish`}
                        title="Qo'ng'iroq"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[#1E40AF] hover:bg-blue-50"
                      >
                        <Phone className="h-3.5 w-3.5" />
                      </a>
                      <a
                        href={`https://t.me/+${digits}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`${r.full_name} ga Telegramda yozish`}
                        title="Telegram"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-sky-600 hover:bg-sky-50"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                    </>
                  )}
                </div>
              );
            },
          },
          {
            key: "debt_uzs",
            header: isCustomers ? "Mijoz qarzi (UZS)" : "Bizning qarz (UZS)",
            align: "right",
            render: (r) => (
              <span className="font-mono font-semibold text-red-700">{formatUzs(r.debt_uzs)}</span>
            ),
          },
          ...(isCustomers
            ? []
            : [
                {
                  key: "debt_usd",
                  header: "Bizning qarz (USD)",
                  align: "right" as const,
                  render: (r: Supplier) => (
                    <span className="font-mono font-semibold text-red-700">
                      {formatUsd(r.debt_usd)}
                    </span>
                  ),
                },
              ]),
          {
            key: "actions",
            header: "Amallar",
            align: "right",
            render: (r) => (
              <div className="flex justify-end gap-1.5">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setHistoryTarget(r);
                  }}
                  aria-label="Harakat tarixi"
                  title="Harakat tarixi"
                  className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-100 hover:text-[#1E40AF]"
                >
                  <History className="h-3 w-3" />
                </button>
                {canViewCustomers && (
                  <>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openSettle(r);
                      }}
                      className="rounded border border-emerald-300 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                    >
                      Hisob-kitob
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openForm(r);
                      }}
                      aria-label="Tahrirlash"
                      className="rounded border border-slate-300 p-1 text-slate-600 hover:bg-slate-100"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </>
                )}
                {(isCustomers ? canViewCustomers : isAdmin) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(r);
                    }}
                    aria-label="O'chirish"
                    className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      {formOpen && (
        <Modal
          onClose={() => setFormOpen(false)}
          title={
            editing
              ? "Kontragentni tahrirlash"
              : isCustomers
                ? "Yangi mijoz"
                : "Yangi ta'minotchi"
          }
          maxWidthClass="max-w-sm"
        >
        <div className="space-y-3 text-xs">
          <div>
            <label htmlFor="cp-full-name" className="mb-1 block font-medium text-slate-700">
              F.I.O yoki tashkilot nomi
            </label>
            <input
              id="cp-full-name"
              type="text"
              placeholder="F.I.O yoki tashkilot nomi"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </div>
          <div>
            <label htmlFor="cp-phone" className="mb-1 block font-medium text-slate-700">
              Telefon
            </label>
            <input
              id="cp-phone"
              type="text"
              placeholder="Telefon (+998...)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setFormOpen(false)}
              className="rounded border border-slate-300 px-3 py-1.5"
            >
              Bekor
            </button>
            <button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || !fullName.trim() || !phone.trim()}
              className="rounded bg-[#1E40AF] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
            >
              Saqlash
            </button>
          </div>
        </div>
        </Modal>
      )}

      {settling && (
        <Modal
          onClose={() => setSettling(null)}
          title={`Hisob-kitob: ${settling.full_name}`}
          maxWidthClass="max-w-sm"
        >
        <div className="space-y-3 text-xs">
          {settling && (
            <p className="text-slate-600">
              Joriy qarz:{" "}
              <strong className="font-mono">{formatUzs(settling.debt_uzs)}</strong>
              {!isCustomers && (
                <>
                  {" / "}
                  <strong className="font-mono">{formatUsd(settling.debt_usd)}</strong>
                </>
              )}
            </p>
          )}

          {isCustomers ? (
            <select
              aria-label="To'lov usuli"
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as "CASH" | "CARD" | "TRANSFER")}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5"
            >
              <option value="CASH">Naqd</option>
              <option value="CARD">Karta</option>
              <option value="TRANSFER">O'tkazma</option>
            </select>
          ) : (
            <select
              aria-label="Hisob-kitob yo'nalishi"
              value={direction}
              onChange={(e) => setDirection(e.target.value as "PAY" | "ACCRUE")}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5"
            >
              <option value="PAY">To'lov qilish (qarzni kamaytirish)</option>
              <option value="ACCRUE">Qarz yozish (kirim hisobidan)</option>
            </select>
          )}

          <div>
            <label htmlFor="cp-settle-uzs" className="mb-1 block text-slate-600">Summa (UZS)</label>
            <NumericInput
              id="cp-settle-uzs"
              value={amountUzs}
              onValueChange={setAmountUzs}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
          </div>

          {!isCustomers && (
            <div>
              <label htmlFor="cp-settle-usd" className="mb-1 block text-slate-600">Summa (USD)</label>
              <NumericInput
                id="cp-settle-usd"
                value={amountUsd}
                onValueChange={setAmountUsd}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              onClick={() => setSettling(null)}
              className="rounded border border-slate-300 px-3 py-1.5"
            >
              Bekor
            </button>
            <button
              onClick={() => settleMutation.mutate()}
              disabled={settleMutation.isPending}
              className="rounded bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Tasdiqlash
            </button>
          </div>
        </div>
        </Modal>
      )}
      {historyTarget && (
        <Modal
          onClose={() => setHistoryTarget(null)}
          title={`${historyTarget.full_name} — ${isCustomers ? "Mijoz" : "Ta'minotchi"} profili va harakati`}
          maxWidthClass="max-w-3xl"
        >
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              <div>
                <span className="text-slate-600">F.I.O / Tashkilot:</span>
                <p className="font-semibold text-slate-900">{historyTarget.full_name}</p>
              </div>
              <div>
                <span className="text-slate-600">Telefon:</span>
                <p className="font-mono font-semibold text-slate-900">{historyTarget.phone}</p>
              </div>
              <div>
                <span className="text-slate-600">Joriy qarz:</span>
                <p className="font-mono font-semibold text-red-700">
                  {formatUzs(historyTarget.debt_uzs)}
                  {"debt_usd" in historyTarget && ` / ${formatUsd(historyTarget.debt_usd)}`}
                </p>
              </div>
            </div>
            {cpHistoryError ? (
              <div className="rounded border border-red-200 bg-red-50 p-3 text-red-700">
                Harakat tarixini yuklashda xatolik yuz berdi.
              </div>
            ) : (
            <DataGrid<CounterpartyHistoryItem>
              rows={cpHistory}
              isLoading={cpHistoryLoading}
              getRowKey={(h) => h.id}
              emptyText="Bu kontragent bo'yicha harakatlar hali yo'q"
              columns={[
                { key: "date", header: "Sana", render: (h) => formatDateTime(h.date) },
                {
                  key: "kind",
                  header: "Harakat",
                  render: (h) => translateLabel(HISTORY_KIND_LABELS, h.kind),
                },
                { key: "doc", header: "Hujjat №", render: (h) => h.doc_number },
                ...(isCustomers
                  ? [
                      {
                        key: "amt",
                        header: "Summa (UZS)",
                        align: "right" as const,
                        render: (h: CounterpartyHistoryItem) => formatUzs(h.amount_uzs),
                      },
                      {
                        key: "debt",
                        header: "Nasiya / Qoldiq",
                        align: "right" as const,
                        render: (h: CounterpartyHistoryItem) => formatUzs(h.debt_uzs),
                      },
                    ]
                  : [
                      {
                        key: "wh",
                        header: "Ombor",
                        render: (h: CounterpartyHistoryItem) => h.warehouse ?? "—",
                      },
                      {
                        key: "st",
                        header: "Holati",
                        render: (h: CounterpartyHistoryItem) =>
                          h.status ? translateLabel(DOC_STATUS_LABELS, h.status) : "—",
                      },
                      {
                        key: "usd",
                        header: "Summa ($)",
                        align: "right" as const,
                        render: (h: CounterpartyHistoryItem) => formatUsd(h.amount_usd),
                      },
                    ]),
                { key: "note", header: "Izoh", render: (h) => h.note || "—" },
              ]}
            />
            )}
          </div>
        </Modal>
      )}
      {deleteTarget && (
        <ConfirmModal
          open
          message={`"${deleteTarget.full_name}" ni o'chirishni tasdiqlaysizmi?`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            deleteMutation.mutate(deleteTarget.id);
            setDeleteTarget(null);
          }}
        />
      )}
    </div>
  );
};
