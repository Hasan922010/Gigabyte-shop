import React, { Suspense, lazy, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ensureAccessToken } from "./api/client";
import { authApi } from "./api/endpoints";
import { LoginScreen } from "./components/LoginScreen";
import { MainLayout } from "./layouts/MainLayout";
import { applyTheme, applyUiFontSize, useAppStore } from "./store/useAppStore";
import type { TabKey } from "./types";
import { ALL_TAB_OPTIONS, getAllowedTabs } from "./utils/permissions";

const TAB_TITLES: Record<TabKey, string> = {
  ...Object.fromEntries(ALL_TAB_OPTIONS.map((t) => [t.key, t.label])),
  users: "Xodimlar",
  trash: "Karzina",
} as Record<TabKey, string>;

const DashboardPage = lazy(() =>
  import("./pages/Dashboard/DashboardPage").then((m) => ({ default: m.DashboardPage }))
);
const POSPage = lazy(() => import("./pages/POS/POSPage").then((m) => ({ default: m.POSPage })));
const ProductsPage = lazy(() =>
  import("./pages/Products/ProductsPage").then((m) => ({ default: m.ProductsPage }))
);
const WarehousePage = lazy(() =>
  import("./pages/Warehouse/WarehousePage").then((m) => ({ default: m.WarehousePage }))
);
const CounterpartiesPage = lazy(() =>
  import("./pages/Counterparties/CounterpartiesPage").then((m) => ({ default: m.CounterpartiesPage }))
);
const FinancePage = lazy(() =>
  import("./pages/Finance/FinancePage").then((m) => ({ default: m.FinancePage }))
);
const ReportsPage = lazy(() =>
  import("./pages/Reports/ReportsPage").then((m) => ({ default: m.ReportsPage }))
);
const CurrencyPage = lazy(() =>
  import("./pages/Currency/CurrencyPage").then((m) => ({ default: m.CurrencyPage }))
);
const UsersPage = lazy(() =>
  import("./pages/Users/UsersPage").then((m) => ({ default: m.UsersPage }))
);
const TrashPage = lazy(() =>
  import("./pages/Trash/TrashPage").then((m) => ({ default: m.TrashPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/Settings/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

const PAGE_BY_KEY: Record<TabKey, React.ReactNode> = {
  dashboard: <DashboardPage />,
  pos: <POSPage />,
  products: <ProductsPage />,
  warehouse: <WarehousePage />,
  counterparties: <CounterpartiesPage />,
  finance: <FinancePage />,
  reports: <ReportsPage />,
  currency: <CurrencyPage />,
  users: <UsersPage />,
  trash: <TrashPage />,
  settings: <SettingsPage />,
};

export const App: React.FC = () => {
  const user = useAppStore((s) => s.user);
  const accessToken = useAppStore((s) => s.accessToken);
  const setUser = useAppStore((s) => s.setUser);
  const logout = useAppStore((s) => s.logout);
  const openTabs = useAppStore((s) => s.openTabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const openTab = useAppStore((s) => s.openTab);
  const uiFontSize = useAppStore((s) => s.settings.uiFontSize);
  const theme = useAppStore((s) => s.settings.theme);
  const queryClient = useQueryClient();

  useEffect(() => {
    applyUiFontSize(uiFontSize);
  }, [uiFontSize]);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq?.addEventListener?.("change", onChange);
    return () => mq?.removeEventListener?.("change", onChange);
  }, [theme]);

  useEffect(() => {
    if (!user) {
      queryClient.clear();
      return;
    }
    let cancelled = false;
    ensureAccessToken()
      .then(() => authApi.me())
      .then((fresh) => {
        if (!cancelled) setUser(fresh);
      })
      .catch(() => {
        if (!cancelled && !useAppStore.getState().accessToken) {
          logout();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, queryClient, setUser, logout]);

  const allowedTabs = getAllowedTabs(user);

  useEffect(() => {
    if (!user || allowedTabs.length === 0) return;
    if (!allowedTabs.includes(activeTabId as TabKey)) {
      const fallback = allowedTabs[0];
      openTab(fallback, TAB_TITLES[fallback] ?? fallback);
    }
  }, [user, allowedTabs, activeTabId, openTab]);

  if (!user) {
    return <LoginScreen />;
  }

  if (!accessToken) {
    return <div className="p-6 text-center text-xs text-slate-600">Yuklanmoqda...</div>;
  }

  return (
    <MainLayout>
      <Suspense fallback={<div className="p-6 text-center text-xs text-slate-600">Yuklanmoqda...</div>}>
        {openTabs
          .filter((tab) => allowedTabs.includes(tab.key))
          .map((tab) => (
            <div key={tab.id} className={tab.id === activeTabId ? "h-full" : "hidden"}>
              {PAGE_BY_KEY[tab.key]}
            </div>
          ))}
      </Suspense>
    </MainLayout>
  );
};

export default App;
