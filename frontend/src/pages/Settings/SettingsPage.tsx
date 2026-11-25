import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authApi } from "../../api/endpoints";
import { DEFAULT_SETTINGS, useAppStore } from "../../store/useAppStore";
import { Modal } from "../../components/ui/Modal";
import { Button } from "../../components/ui/primitives";
import { toast } from "../../store/useToastStore";
import type { AppSettings } from "../../types";

export const SettingsPage: React.FC = () => {
  const user = useAppStore((s) => s.user);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const queryClient = useQueryClient();
  const [form, setForm] = useState<AppSettings>(settings);

  const isAdmin = Boolean(user?.is_superuser || user?.role === "ADMIN");
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState("");
  const [includeCatalog, setIncludeCatalog] = useState(false);
  const [resetError, setResetError] = useState("");

  const resetDbMutation = useMutation({
    mutationFn: () => authApi.resetDatabase(resetPassword, includeCatalog),
    onSuccess: (res) => {
      setResetOpen(false);
      setResetPassword("");
      setResetError("");
      queryClient.invalidateQueries();
      toast.success(res.detail);
    },
    onError: () => setResetError("Admin paroli noto'g'ri yoki ruxsat yo'q."),
  });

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
            <div className="sm:col-span-2">
              <span className="mb-1 block font-medium text-slate-700">Mavzu (Tema)</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ["light", "Yorug'"],
                    ["dark", "Qorong'i"],
                    ["system", "Tizim"],
                  ] as const
                ).map(([value, label]) => (
                  <Button
                    key={value}
                    variant={form.theme === value ? "primary" : "secondary"}
                    aria-pressed={form.theme === value}
                    onClick={() => {
                      setForm((prev) => ({ ...prev, theme: value }));
                      updateSettings({ theme: value });
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <span className="mb-1 block font-medium text-slate-700">Yozuv o&apos;lchami (UI)</span>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {(
                  [
                    ["sm", "Kichik (14px)"],
                    ["md", "Standart (16px)"],
                    ["lg", "Katta (18px)"],
                    ["xl", "Juda katta (20px)"],
                  ] as const
                ).map(([value, label]) => (
                  <Button
                    key={value}
                    variant={form.uiFontSize === value ? "primary" : "secondary"}
                    aria-pressed={form.uiFontSize === value}
                    onClick={() => {
                      setForm((prev) => ({ ...prev, uiFontSize: value }));
                      updateSettings({ uiFontSize: value });
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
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

      {isAdmin && (
        <div className="rounded border border-red-300 bg-white p-4 text-xs lg:col-span-3">
          <h3 className="mb-1 text-sm font-bold text-red-700">
            Ma&apos;lumotlar bazasini tozalash (Test ma&apos;lumotlari)
          </h3>
          <p className="text-slate-600">
            Haqiqiy ishni boshlashdan oldin barcha test savdolari, cheklar, kassa smenalari, pul
            harakatlari, nasiya yozuvlari, ombor hujjatlari va qoldiqlarini o&apos;chiradi.
            Xodimlar, omborlar va valyuta kursi saqlanib qoladi.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={includeCatalog}
                onChange={(e) => setIncludeCatalog(e.target.checked)}
              />
              <span>Tovarlar, kategoriyalar va kontragentlarni ham o&apos;chirish</span>
            </label>
            <Button
              variant="danger"
              onClick={() => {
                setResetPassword("");
                setResetError("");
                setResetOpen(true);
              }}
            >
              Bazani tozalash
            </Button>
          </div>
        </div>
      )}

      {resetOpen && (
        <Modal
          onClose={() => setResetOpen(false)}
          title="Ma'lumotlar bazasini tozalashni tasdiqlash"
          maxWidthClass="max-w-sm"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setResetError("");
              resetDbMutation.mutate();
            }}
            className="space-y-3 text-xs"
          >
            <p className="rounded bg-red-50 p-2.5 text-red-800">
              Diqqat! Barcha test hujjatlari va harakatlari{" "}
              {includeCatalog ? "(hamda tovarlar va kontragentlar) " : ""}butunlay o&apos;chiriladi.
              Tasdiqlash uchun Admin parolingizni kiriting.
            </p>
            <div>
              <label htmlFor="reset-admin-password" className="mb-1 block font-medium text-slate-700">
                Admin paroli *
              </label>
              <input
                id="reset-admin-password"
                type="password"
                required
                autoFocus
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
            </div>
            {resetError && (
              <p role="alert" className="text-red-600">
                {resetError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setResetOpen(false)}>
                Bekor
              </Button>
              <Button type="submit" variant="danger" disabled={resetDbMutation.isPending}>
                {resetDbMutation.isPending ? "Tozalanmoqda..." : "Ha, tozalash"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

