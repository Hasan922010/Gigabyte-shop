import React, { useState } from "react";
import { DEFAULT_SETTINGS, useAppStore } from "../../store/useAppStore";
import { toast } from "../../store/useToastStore";
import type { AppSettings } from "../../types";

export const SettingsPage: React.FC = () => {
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [form, setForm] = useState<AppSettings>(settings);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings(form);
    toast.success("Sozlamalar saqlandi");
  };

  const handleReset = () => {
    setForm(DEFAULT_SETTINGS);
    updateSettings(DEFAULT_SETTINGS);
    toast.info("Standart sozlamalar tiklandi");
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      toast.error("Logo hajmi 512 KB dan oshmasligi kerak");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setForm((prev) => ({ ...prev, logoDataUrl: String(reader.result ?? "") }));
    reader.readAsDataURL(file);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded border border-slate-300 bg-white p-4 text-xs lg:col-span-2"
      >
        <div>
          <h3 className="mb-2 border-b border-slate-200 pb-1 text-sm font-bold text-slate-900">
            Dastur sozlamalari
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Dastur sarlavhasi</label>
              <input
                type="text"
                value={form.appTitle}
                onChange={(e) => setForm({ ...form, appTitle: e.target.value })}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Chek qog&apos;oz kengligi</label>
              <select
                value={form.receiptWidthMm}
                onChange={(e) =>
                  setForm({ ...form, receiptWidthMm: e.target.value as AppSettings["receiptWidthMm"] })
                }
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              >
                <option value="58">58 mm</option>
                <option value="76">76 mm</option>
                <option value="80">80 mm</option>
              </select>
            </div>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={form.autoPrintReceipt}
                onChange={(e) => setForm({ ...form, autoPrintReceipt: e.target.checked })}
              />
              <span>Savdo yakunlanganda chekni avtomatik chop etish</span>
            </label>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-slate-700">Do&apos;kon logotipi (Dastur va Chek uchun, max 512 KB)</label>
              <div className="flex flex-wrap items-center gap-3">
                <input type="file" accept="image/*" onChange={handleLogoChange} className="text-xs" />
                {form.logoDataUrl && (
                  <>
                    <img src={form.logoDataUrl} alt="Logo" className="h-9 w-9 rounded border border-slate-200 object-contain" />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, logoDataUrl: "" })}
                      className="rounded border border-red-200 px-2 py-1 text-[11px] text-red-600 hover:bg-red-50"
                    >
                      O&apos;chirish
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div>
          <h3 className="mb-2 border-b border-slate-200 pb-1 text-sm font-bold text-slate-900">
            Chek ma&apos;lumotlari
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-medium text-slate-700">Do&apos;kon nomi *</label>
              <input
                required
                type="text"
                value={form.storeName}
                onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Faoliyat / Taglavha</label>
              <input
                type="text"
                value={form.storeSubtitle}
                onChange={(e) => setForm({ ...form, storeSubtitle: e.target.value })}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Telefon raqam</label>
              <input
                type="text"
                value={form.storePhone}
                onChange={(e) => setForm({ ...form, storePhone: e.target.value })}
                placeholder="+998 90 123 45 67"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">Sotuvchi / Kassir matni</label>
              <input
                type="text"
                value={form.sellerInfo}
                onChange={(e) => setForm({ ...form, sellerInfo: e.target.value })}
                placeholder="Bo'sh qolsa kassir logini chiqadi"
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-slate-700">Do&apos;kon manzili</label>
              <input
                type="text"
                value={form.storeAddress}
                onChange={(e) => setForm({ ...form, storeAddress: e.target.value })}
                placeholder="Toshkent sh., Malika bozori..."
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block font-medium text-slate-700">Chek pastki matni</label>
              <textarea
                rows={2}
                value={form.receiptFooter}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleReset}
            className="rounded border border-slate-300 px-3 py-1.5 hover:bg-slate-50"
          >
            Standartga qaytarish
          </button>
          <button
            type="submit"
            className="rounded bg-[#1E40AF] px-4 py-1.5 font-semibold text-white hover:bg-blue-800"
          >
            Saqlash
          </button>
        </div>
      </form>

      <div className="rounded border border-slate-300 bg-white p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-900">Chek ko&apos;rinishi ({form.receiptWidthMm} mm)</h3>
        <div className="mx-auto max-w-[260px] rounded border border-dashed border-slate-400 bg-slate-50 p-3 font-mono text-[11px] text-slate-900">
          <div className="border-b border-dashed border-slate-400 pb-2 text-center">
            {form.logoDataUrl && (
              <img src={form.logoDataUrl} alt="Logo" className="mx-auto mb-1 max-h-12 object-contain" />
            )}
            <p className="text-sm font-bold">{form.storeName || "GIGABAYTE"}</p>
            {form.storeSubtitle && <p>{form.storeSubtitle}</p>}
            {form.storePhone && <p>Tel: {form.storePhone}</p>}
            {form.storeAddress && <p>{form.storeAddress}</p>}
            <p>Chek: CHK-20261114-001</p>
            <p>Sotuvchi: {form.sellerInfo || "kassir"}</p>
          </div>
          <div className="my-2 flex justify-between border-b border-dashed border-slate-400 pb-2">
            <span>Namuna tovar</span>
            <span>1 × 150 000 so&apos;m</span>
          </div>
          {form.receiptFooter && <p className="text-center text-[10px]">{form.receiptFooter}</p>}
        </div>
      </div>
    </div>
  );
};

