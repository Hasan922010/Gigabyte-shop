import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { productsApi, salesApi } from "../api/endpoints";
import { toast } from "../store/useToastStore";
import type { Customer, Product, Supplier } from "../types";
import { Modal } from "./ui/Modal";
import { NumericInput } from "./ui/NumericInput";

interface QuickCounterpartyModalProps {
  kind: "customer" | "supplier";
  onClose: () => void;
  onCreated: (created: Customer | Supplier) => void;
}

export const QuickCounterpartyModal: React.FC<QuickCounterpartyModalProps> = ({
  kind,
  onClose,
  onCreated,
}) => {
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const isCustomer = kind === "customer";

  const mutation = useMutation({
    mutationFn: () =>
      isCustomer
        ? salesApi.createCustomer({ full_name: fullName, phone })
        : salesApi.createSupplier({ full_name: fullName, phone }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: [isCustomer ? "customers" : "suppliers"] });
      toast.success(isCustomer ? "Mijoz yaratildi" : "Ta'minotchi yaratildi");
      onCreated(created);
      onClose();
    },
    onError: () => toast.error("Yaratishda xatolik (telefon unikal bo'lishi kerak)"),
  });

  return (
    <Modal
      title={isCustomer ? "Yangi mijoz yaratish" : "Yangi ta'minotchi yaratish"}
      onClose={onClose}
      maxWidthClass="max-w-sm"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-3 text-xs"
      >
        <div>
          <label htmlFor="quick-cp-name" className="mb-1 block font-medium text-slate-700">
            F.I.O yoki tashkilot nomi
          </label>
          <input
            id="quick-cp-name"
            required
            autoFocus
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="F.I.O yoki tashkilot nomi"
            className="w-full rounded border border-slate-300 px-2.5 py-1.5"
          />
        </div>
        <div>
          <label htmlFor="quick-cp-phone" className="mb-1 block font-medium text-slate-700">
            Telefon
          </label>
          <input
            id="quick-cp-phone"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Telefon (+998901234567)"
            className="w-full rounded border border-slate-300 px-2.5 py-1.5"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded border border-slate-300 px-3 py-1.5">
            Bekor
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded bg-[#1E40AF] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
          >
            Yaratish va tanlash
          </button>
        </div>
      </form>
    </Modal>
  );
};

interface QuickProductModalProps {
  onClose: () => void;
  onCreated: (created: Product) => void;
}

export const QuickProductModal: React.FC<QuickProductModalProps> = ({ onClose, onCreated }) => {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [category, setCategory] = useState("");
  const [costUsd, setCostUsd] = useState("0.00");
  const [sellUsd, setSellUsd] = useState("0.00");
  const [hasSerial, setHasSerial] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: productsApi.categories,
  });

  useEffect(() => {
    if (!category && categories.length > 0) {
      setCategory(String(categories[0].id));
    }
  }, [category, categories]);

  const mutation = useMutation({
    mutationFn: () =>
      productsApi.createProduct({
        name,
        sku,
        barcode,
        category: Number(category),
        cost_price_usd: costUsd || "0.00",
        selling_price_usd: sellUsd || "0.00",
        has_serial_number: hasSerial,
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast.success(`"${created.name}" yaratildi`);
      onCreated(created);
      onClose();
    },
    onError: () => toast.error("Tovar yaratishda xatolik (SKU/shtrix-kod unikal bo'lishi kerak)"),
  });

  return (
    <Modal title="Yangi tovar yaratish" onClose={onClose} maxWidthClass="max-w-md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-2.5 text-xs"
      >
        <input
          required
          autoFocus
          aria-label="Tovar nomi"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tovar nomi *"
          className="w-full rounded border border-slate-300 px-2.5 py-1.5"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            required
            aria-label="Artikul (SKU)"
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            placeholder="Artikul (SKU) *"
            className="rounded border border-slate-300 px-2.5 py-1.5"
          />
          <input
            required
            aria-label="Shtrix-kod"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            placeholder="Shtrix-kod *"
            className="rounded border border-slate-300 px-2.5 py-1.5"
          />
        </div>
        <select
          required
          aria-label="Kategoriya"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full rounded border border-slate-300 px-2.5 py-1.5"
        >
          <option value="">Kategoriya tanlang...</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="quick-prod-cost" className="mb-0.5 block text-[11px] text-slate-600">Tan narx ($)</label>
            <NumericInput
              id="quick-prod-cost"
              value={costUsd}
              onValueChange={setCostUsd}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
          </div>
          <div>
            <label htmlFor="quick-prod-sell" className="mb-0.5 block text-[11px] text-slate-600">Sotuv narx ($)</label>
            <NumericInput
              id="quick-prod-sell"
              value={sellUsd}
              onValueChange={setSellUsd}
              className="w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-slate-700">
          <input
            type="checkbox"
            checked={hasSerial}
            onChange={(e) => setHasSerial(e.target.checked)}
          />
          Seriya raqami (S/N / IMEI) bilan hisoblanadi
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded border border-slate-300 px-3 py-1.5">
            Bekor
          </button>
          <button
            type="submit"
            disabled={mutation.isPending || !category}
            className="rounded bg-[#1E40AF] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
          >
            Yaratish va tanlash
          </button>
        </div>
      </form>
    </Modal>
  );
};

