import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Clock,
  Download,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Users,
} from "lucide-react";
import { salesApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import { ConfirmModal } from "../../components/ui/ConfirmModal";
import { Modal } from "../../components/ui/Modal";
import { NumericInput } from "../../components/ui/NumericInput";
import { QueryErrorBanner } from "../../components/ui/primitives";
import { toast } from "../../store/useToastStore";
import type { CashMovement, CashShift, Customer, Sale } from "../../types";
import { formatDateTime, formatUsd, formatUzs } from "../../utils/format";
import { downloadXlsx } from "../../utils/xlsx";
import {
  CASH_MOVEMENT_LABELS,
  SALE_STATUS_LABELS,
  SHIFT_STATUS_LABELS,
  translateLabel,
} from "../../utils/labels";

type FinanceSection = "customers" | "receipts" | "movements" | "shifts";

export const FinancePage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activeSection, setActiveSection] = useState<FinanceSection | null>(null);
  const [openingCash, setOpeningCash] = useState("0");
  const [closingCash, setClosingCash] = useState("");
  const [payCustomer, setPayCustomer] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState("");

  // Customer CRUD modal
  const [custModal, setCustModal] = useState(false);
  const [editingCust, setEditingCust] = useState<Customer | null>(null);
  const [custName, setCustName] = useState("");
  const [custPhone, setCustPhone] = useState("");

  // Manual cash in / out modal
  const [cashModal, setCashModal] = useState<"CASH_IN" | "CASH_OUT" | null>(null);
  const [cashUzs, setCashUzs] = useState("0");
  const [cashUsd, setCashUsd] = useState("0");
  const [cashNote, setCashNote] = useState("");
  const [confirmState, setConfirmState] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const { data: shifts = [], isLoading: shiftsLoading } = useQuery({
    queryKey: ["shifts"],
    queryFn: salesApi.shifts,
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["customers"],
    queryFn: () => salesApi.customers(),
  });

  const {
    data: receipts = [],
    isLoading: receiptsLoading,
    isError: receiptsError,
    refetch: refetchReceipts,
  } = useQuery({
    queryKey: ["receipts"],
    queryFn: salesApi.receipts,
  });

  const { data: cashMovements = [], isLoading: movementsLoading } = useQuery({
    queryKey: ["cash-movements"],
    queryFn: salesApi.cashMovements,
  });

  const cashMutation = useMutation({
    mutationFn: () => {
      if (!cashModal) throw new Error("No type");
      return salesApi.createCashMovement({
        movement_type: cashModal,
        amount_uzs: cashUzs || "0",
        amount_usd: cashUsd || "0",
        note: cashNote,
      });
    },
    onSuccess: () => {
      setCashModal(null);
      setCashUzs("0");
      setCashUsd("0");
      setCashNote("");
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
      toast.success("Kassa harakati saqlandi");
    },
    onError: () => toast.error("Summa kiriting yoki ochiq smena mavjudligini tekshiring"),
  });

  const openShift = shifts.find((s) => s.status === "OPEN");
  const openShiftBalance = React.useMemo(() => {
    const earliestShift =
      shifts.length > 0
        ? shifts.reduce((min, s) => (s.id < min.id ? s : min), shifts[0])
        : null;
    let uzs = earliestShift ? Number(earliestShift.opening_cash_uzs || 0) : 0;
    let usd = 0;
    for (const m of cashMovements) {
      const mUzs = Number(m.amount_uzs || 0);
      const mUsd = Number(m.amount_usd || 0);
      if (m.movement_type === "CASH_OUT" || m.movement_type === "REFUND_OUT") {
        uzs -= mUzs;
        usd -= mUsd;
      } else {
        uzs += mUzs;
        usd += mUsd;
      }
    }
    return { uzs, usd };
  }, [shifts, cashMovements]);

  const openMutation = useMutation({
    mutationFn: () => salesApi.openShift(openingCash || "0"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shifts"] });
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
    },
  });

  const closeMutation = useMutation({
    mutationFn: (id: number) => salesApi.closeShift(id, closingCash || "0"),
    onSuccess: () => {
      setClosingCash("");
      queryClient.invalidateQueries({ queryKey: ["shifts"] });
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
    },
  });

  const payDebtMutation = useMutation({
    mutationFn: () => {
      if (!payCustomer) throw new Error("No customer");
      return salesApi.payDebt(payCustomer.id, payAmount, "CASH");
    },
    onSuccess: () => {
      setPayCustomer(null);
      setPayAmount("");
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
    },
  });

  const saveCustMutation = useMutation({
    mutationFn: () =>
      editingCust
        ? salesApi.updateCustomer(editingCust.id, { full_name: custName, phone: custPhone })
        : salesApi.createCustomer({ full_name: custName, phone: custPhone }),
    onSuccess: () => {
      setCustModal(false);
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });

  const deleteCustMutation = useMutation({
    mutationFn: (id: number) => salesApi.deleteCustomer(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customers"] }),
  });

  const returnReceiptMutation = useMutation({
    mutationFn: (id: number) => salesApi.returnReceipt(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["receipts"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
      queryClient.invalidateQueries({ queryKey: ["stock"] });
      queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 md:rounded md:border-slate-300 md:p-3">
        <h2 className="mb-2 text-sm font-bold text-slate-900">Kassa smenasi</h2>
        {openShift ? (
          <div className="flex flex-col gap-2 text-xs md:flex-row md:flex-wrap md:items-center">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-800 md:rounded md:px-2">
                Smena #{openShift.id} ochiq ({openShift.cashier_username})
              </span>
              <span className="rounded-full bg-blue-50 px-2.5 py-1 font-mono font-semibold text-[#1E40AF] md:rounded md:px-2">
                Kassa: {formatUzs(openShiftBalance.uzs)} / {formatUsd(openShiftBalance.usd)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 md:flex md:items-center">
              <button
                type="button"
                onClick={() => setCashModal("CASH_IN")}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 font-semibold text-white hover:bg-emerald-800 md:rounded md:py-1"
              >
                <ArrowDownLeft className="h-3.5 w-3.5" /> Pul kirim
              </button>
              <button
                type="button"
                onClick={() => setCashModal("CASH_OUT")}
                className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#1E40AF] px-3 py-2 font-semibold text-white hover:bg-blue-800 md:rounded md:py-1"
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> Pul chiqim
              </button>
            </div>
            <div className="flex items-center gap-2">
              <NumericInput
                value={closingCash}
                onValueChange={setClosingCash}
                placeholder="Yopish naqd summasi"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-2.5 py-2 font-mono md:flex-none md:rounded md:py-1"
              />
              <button
                type="button"
                onClick={() => closeMutation.mutate(openShift.id)}
                className="shrink-0 rounded-xl bg-red-600 px-3 py-2 font-semibold text-white hover:bg-red-700 md:rounded md:py-1"
              >
                Smenani yopish
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs">
            <NumericInput
              value={openingCash}
              onValueChange={setOpeningCash}
              placeholder="Boshlang'ich naqd"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-2.5 py-2 font-mono md:flex-none md:rounded md:py-1"
            />
            <button
              type="button"
              onClick={() => openMutation.mutate()}
              className="shrink-0 rounded-xl bg-[#1E40AF] px-3.5 py-2 font-semibold text-white hover:bg-blue-800 md:rounded md:px-3 md:py-1"
            >
              Smenani ochish
            </button>
          </div>
        )}
      </div>

      {activeSection === null && (
        <div className="grid grid-cols-2 gap-2.5 md:gap-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setActiveSection("customers")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-[#1E40AF] bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-blue-50 p-2 text-[#1E40AF]">
                <Users className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {customers.length} ta
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Mijozlar va Nasiya
            </h3>
            <p className="mt-1 font-mono text-xs text-slate-600">
              Jami qarz: {formatUzs(customers.reduce((acc, c) => acc + Number(c.debt_uzs), 0))}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("receipts")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-[#1E40AF] bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-blue-50 p-2 text-[#1E40AF]">
                <Receipt className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {receipts.length} ta
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Savdo cheklari
            </h3>
            <p className="mt-1 text-xs text-slate-600">Sotuv cheklari va qaytarishlar</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("movements")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-emerald-600 bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-emerald-50 p-2 text-emerald-700">
                <ArrowLeftRight className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {cashMovements.length} ta
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Kassa harakatlari
            </h3>
            <p className="mt-1 text-xs text-slate-600">Pul kirim va chiqim amallari</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection("shifts")}
            className="group flex flex-col items-start rounded-md border border-slate-300 border-t-2 border-t-indigo-600 bg-white p-4 text-left shadow-xs transition-all hover:border-[#1E40AF] hover:shadow-md"
          >
            <div className="flex w-full items-center justify-between">
              <span className="rounded bg-indigo-50 p-2 text-indigo-700">
                <Clock className="h-5 w-5" />
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                {shifts.length} ta
              </span>
            </div>
            <h3 className="mt-3 text-sm font-bold text-slate-900 group-hover:text-[#1E40AF]">
              Smenalar tarixi
            </h3>
            <p className="mt-1 text-xs text-slate-600">Ochilgan va yopilgan smenalar</p>
          </button>
        </div>
      )}

      {activeSection === "customers" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-white px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSection(null)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Bo&apos;limlar
              </button>
              <h3 className="text-sm font-bold text-slate-900">Mijozlar va Nasiya</h3>
            </div>
            <button
              onClick={() => {
                setEditingCust(null);
                setCustName("");
                setCustPhone("");
                setCustModal(true);
              }}
              className="flex items-center gap-1 rounded bg-[#1E40AF] px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Plus className="h-3.5 w-3.5" /> Yangi mijoz
            </button>
          </div>
          <DataGrid<Customer>
            rows={customers}
            getRowKey={(c) => c.id}
            columns={[
              { key: "name", header: "Mijoz", render: (c) => c.full_name },
              { key: "phone", header: "Telefon", render: (c) => c.phone },
              { key: "debt", header: "Qarz (UZS)", align: "right", render: (c) => formatUzs(c.debt_uzs) },
              {
                key: "pay",
                header: "To'lov / Amallar",
                align: "center",
                render: (c) => (
                  <div className="flex items-center justify-center gap-1.5">
                    {Number(c.debt_uzs) > 0 && (
                      <button
                        onClick={() => {
                          setPayCustomer(c);
                          setPayAmount(c.debt_uzs);
                        }}
                        className="rounded bg-[#1E40AF] px-2 py-0.5 text-[11px] font-semibold text-white"
                      >
                        To&apos;lash
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Mijozni tahrirlash"
                      onClick={() => {
                        setEditingCust(c);
                        setCustName(c.full_name);
                        setCustPhone(c.phone);
                        setCustModal(true);
                      }}
                      className="rounded p-1 text-slate-600 hover:bg-slate-200 hover:text-[#1E40AF]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() =>
                        setConfirmState({
                          message: `'${c.full_name}' o'chirilsinmi?`,
                          onConfirm: () => deleteCustMutation.mutate(c.id),
                        })
                      }
                      aria-label="Mijozni o'chirish"
                      className="rounded p-1 text-slate-600 hover:bg-red-100 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ),
              },
            ]}
          />
        </div>
      )}

      {activeSection === "receipts" && (
        <div className="space-y-2">
          {receiptsError && <QueryErrorBanner onRetry={() => refetchReceipts()} />}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-white px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSection(null)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Bo&apos;limlar
              </button>
              <h3 className="text-sm font-bold text-slate-900">Savdo cheklari</h3>
            </div>
            {receipts.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadXlsx(
                    "savdo-cheklari.xlsx",
                    ["Chek №", "Sana", "Kassir", "Mijoz", "Jami (UZS)", "Nasiya (UZS)", "Holat"],
                    receipts.map((r) => [
                      r.receipt_number,
                      formatDateTime(r.created_at),
                      r.cashier_username,
                      r.customer_name ?? "Chakana mijoz",
                      Number(r.total_uzs || 0),
                      Number(r.debt_uzs || 0),
                      translateLabel(SALE_STATUS_LABELS, r.status),
                    ])
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> XLSX eksport
              </button>
            )}
          </div>
          <DataGrid<Sale>
            rows={receipts}
            getRowKey={(r) => r.id}
            isLoading={receiptsLoading}
            columns={[
              { key: "num", header: "Chek №", render: (r) => r.receipt_number },
              { key: "cashier", header: "Kassir", render: (r) => r.cashier_username },
              { key: "cust", header: "Mijoz", render: (r) => r.customer_name ?? "—" },
              { key: "total", header: "Jami", align: "right", render: (r) => formatUzs(r.total_uzs) },
              { key: "debt", header: "Nasiya", align: "right", render: (r) => formatUzs(r.debt_uzs) },
              { key: "status", header: "Holat", render: (r) => translateLabel(SALE_STATUS_LABELS, r.status) },
              {
                key: "actions",
                header: "Amal",
                align: "center",
                render: (r) =>
                  r.status === "COMPLETED" ? (
                    <button
                      onClick={() =>
                        setConfirmState({
                          message: `Chek ${r.receipt_number} qaytarilsinmi?`,
                          onConfirm: () => returnReceiptMutation.mutate(r.id),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-red-300 px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
                    >
                      <RotateCcw className="h-3 w-3" /> Qaytarish
                    </button>
                  ) : (
                    "—"
                  ),
              },
            ]}
          />
        </div>
      )}

      {activeSection === "movements" && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-300 bg-white px-3 py-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveSection(null)}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Bo&apos;limlar
              </button>
              <h3 className="text-sm font-bold text-slate-900">Kassa harakatlari (Pul kirim / chiqim)</h3>
            </div>
            {cashMovements.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadXlsx(
                    "kassa-harakati.xlsx",
                    ["Sana / Vaqt", "Smena", "Turi", "UZS", "USD", "Izoh", "Kassir"],
                    cashMovements.map((m) => [
                      formatDateTime(m.created_at),
                      `#${m.shift}`,
                      translateLabel(CASH_MOVEMENT_LABELS, m.movement_type),
                      Number(m.amount_uzs || 0),
                      Number(m.amount_usd || 0),
                      m.note || "",
                      m.created_by_username,
                    ])
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> XLSX eksport
              </button>
            )}
          </div>
          <DataGrid<CashMovement>
            rows={cashMovements}
            getRowKey={(m) => m.id}
            isLoading={movementsLoading}
            emptyText="Kassa harakatlari yo'q"
            columns={[
              { key: "date", header: "Sana / Vaqt", render: (m) => formatDateTime(m.created_at) },
              { key: "shift", header: "Smena", render: (m) => `#${m.shift}` },
              { key: "type", header: "Turi", render: (m) => translateLabel(CASH_MOVEMENT_LABELS, m.movement_type) },
              { key: "uzs", header: "UZS", align: "right", render: (m) => formatUzs(m.amount_uzs) },
              { key: "usd", header: "USD", align: "right", render: (m) => formatUsd(m.amount_usd) },
              { key: "note", header: "Izoh", render: (m) => m.note || "—" },
              { key: "user", header: "Kassir", render: (m) => m.created_by_username },
            ]}
          />
        </div>
      )}

      {activeSection === "shifts" && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 rounded border border-slate-300 bg-white px-3 py-2">
            <button
              type="button"
              onClick={() => setActiveSection(null)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Bo&apos;limlar
            </button>
            <h3 className="text-sm font-bold text-slate-900">Smenalar tarixi</h3>
          </div>
          <DataGrid<CashShift>
            rows={shifts}
            getRowKey={(s) => s.id}
            isLoading={shiftsLoading}
            columns={[
              { key: "id", header: "#", render: (s) => s.id },
              { key: "cashier", header: "Kassir", render: (s) => s.cashier_username },
              { key: "status", header: "Holat", render: (s) => translateLabel(SHIFT_STATUS_LABELS, s.status) },
              { key: "open", header: "Ochilish", align: "right", render: (s) => formatUzs(s.opening_cash_uzs) },
              { key: "close", header: "Yopilish", align: "right", render: (s) => formatUzs(s.closing_cash_uzs) },
            ]}
          />
        </div>
      )}

      {payCustomer && (
        <Modal
          onClose={() => setPayCustomer(null)}
          title={`${payCustomer.full_name} — Nasiya to'lovi`}
          maxWidthClass="max-w-sm"
        >
          <div className="space-y-3 text-xs">
            <div>
              <label htmlFor="finance-pay-amount" className="mb-1 block font-medium text-slate-700">
                To&apos;lov summasi (UZS)
              </label>
              <NumericInput
                id="finance-pay-amount"
                value={payAmount}
                onValueChange={setPayAmount}
                className="w-full rounded border border-slate-300 px-3 py-1.5 font-mono text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayCustomer(null)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50"
              >
                Bekor
              </button>
              <button
                type="button"
                onClick={() => payDebtMutation.mutate()}
                className="rounded bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Qabul qilish
              </button>
            </div>
          </div>
        </Modal>
      )}

      {custModal && (
        <Modal
          onClose={() => setCustModal(false)}
          title={editingCust ? "Mijozni tahrirlash" : "Yangi mijoz"}
          maxWidthClass="max-w-sm"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveCustMutation.mutate();
            }}
            className="space-y-3 text-xs"
          >
            <input
              required
              autoFocus
              aria-label="Mijoz F.I.O."
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              placeholder="F.I.O."
              className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            />
            <input
              required
              aria-label="Mijoz telefon raqami"
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              placeholder="+998901234567"
              className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCustModal(false)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50"
              >
                Bekor
              </button>
              <button
                type="submit"
                className="rounded bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Saqlash
              </button>
            </div>
          </form>
        </Modal>
      )}

      {cashModal && (
        <Modal
          onClose={() => setCashModal(null)}
          title={cashModal === "CASH_IN" ? "Kassaga pul kirim" : "Kassadan pul chiqim"}
          maxWidthClass="max-w-sm"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!cashMutation.isPending) cashMutation.mutate();
            }}
            className="space-y-3 text-xs"
          >
            <div>
              <label htmlFor="cash-movement-uzs" className="mb-1 block text-slate-600">Summa (UZS)</label>
              <NumericInput
                id="cash-movement-uzs"
                autoFocus
                value={cashUzs}
                onValueChange={setCashUzs}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>
            <div>
              <label htmlFor="cash-movement-usd" className="mb-1 block text-slate-600">Summa (USD)</label>
              <NumericInput
                id="cash-movement-usd"
                value={cashUsd}
                onValueChange={setCashUsd}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>
            <div>
              <label htmlFor="cash-movement-note" className="mb-1 block text-slate-600">Izoh</label>
              <input
                id="cash-movement-note"
                type="text"
                value={cashNote}
                onChange={(e) => setCashNote(e.target.value)}
                placeholder="Sababi (masalan: xarajat, kassa to'ldirish)"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCashModal(null)}
                className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50"
              >
                Bekor
              </button>
              <button
                type="submit"
                disabled={cashMutation.isPending}
                className="rounded bg-[#1E40AF] px-3 py-1.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Saqlash
              </button>
            </div>
          </form>
        </Modal>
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
