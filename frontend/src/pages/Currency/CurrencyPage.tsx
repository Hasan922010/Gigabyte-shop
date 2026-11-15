import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { currencyApi } from "../../api/endpoints";
import { DataGrid } from "../../components/DataGrid";
import { NumericInput } from "../../components/ui/NumericInput";
import { useAppStore } from "../../store/useAppStore";
import type { CurrencyRate } from "../../types";
import { formatUzs } from "../../utils/format";

export const CurrencyPage: React.FC = () => {
  const user = useAppStore((s) => s.user);
  const setShopRate = useAppStore((s) => s.setShopRate);
  const queryClient = useQueryClient();
  const [manualRate, setManualRate] = useState("");
  const isAdmin = Boolean(user?.is_superuser || user?.role === "ADMIN");

  const { data: history = [] } = useQuery({
    queryKey: ["currency", "history"],
    queryFn: currencyApi.getHistory,
  });

  const manualMutation = useMutation({
    mutationFn: (rate: string) => currencyApi.setManual(rate),
    onSuccess: (res) => {
      setShopRate(Number(res.shop_rate));
      setManualRate("");
      queryClient.invalidateQueries({ queryKey: ["currency"] });
    },
  });

  const syncMutation = useMutation({
    mutationFn: currencyApi.syncCbu,
    onSuccess: (res) => {
      setShopRate(Number(res.shop_rate));
      queryClient.invalidateQueries({ queryKey: ["currency"] });
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-slate-900">Valyuta kurslari (USD → UZS)</h2>
        {isAdmin && (
          <button
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
          >
            {syncMutation.isPending ? "Yuklanmoqda..." : "CBU API dan yangilash"}
          </button>
        )}
      </div>

      {isAdmin && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualRate) manualMutation.mutate(manualRate);
          }}
          className="flex flex-wrap items-end gap-2 rounded border border-slate-300 bg-white p-3"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Yangi do&apos;kon sotuv kursi (UZS)
            </label>
            <NumericInput
              required
              value={manualRate}
              onValueChange={setManualRate}
              aria-label="Yangi do'kon sotuv kursi (UZS)"
              placeholder="12 850.00"
              className="rounded border border-slate-300 px-3 py-1.5 font-mono text-xs focus:border-[#1E40AF] focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
            />
          </div>
          <button
            type="submit"
            disabled={manualMutation.isPending}
            className="rounded bg-[#F5C242] px-4 py-1.5 text-xs font-semibold text-slate-900 hover:bg-amber-400"
          >
            Kursni o&apos;rnatish
          </button>
        </form>
      )}

      <DataGrid<CurrencyRate>
        rows={history}
        getRowKey={(r) => r.id}
        columns={[
          { key: "date", header: "Sana", render: (r) => r.date },
          { key: "cbu", header: "CBU kursi", align: "right", render: (r) => formatUzs(r.cbu_rate) },
          { key: "shop", header: "Do'kon kursi", align: "right", render: (r) => formatUzs(r.shop_rate) },
          { key: "source", header: "Manba", render: (r) => r.source },
          { key: "user", header: "Xodim", render: (r) => r.created_by_username ?? "Tizim" },
        ]}
      />
    </div>
  );
};

