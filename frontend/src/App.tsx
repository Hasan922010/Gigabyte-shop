import React, { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { LoginScreen } from "./components/LoginScreen";
import { MainLayout } from "./layouts/MainLayout";
import { CurrencyPage } from "./pages/Currency/CurrencyPage";
import { CounterpartiesPage } from "./pages/Counterparties/CounterpartiesPage";
import { DashboardPage } from "./pages/Dashboard/DashboardPage";
import { FinancePage } from "./pages/Finance/FinancePage";
import { POSPage } from "./pages/POS/POSPage";
import { ProductsPage } from "./pages/Products/ProductsPage";
import { ReportsPage } from "./pages/Reports/ReportsPage";
import { SettingsPage } from "./pages/Settings/SettingsPage";
import { UsersPage } from "./pages/Users/UsersPage";
import { WarehousePage } from "./pages/Warehouse/WarehousePage";
import { useAppStore } from "./store/useAppStore";
import type { TabKey } from "./types";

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
  settings: <SettingsPage />,
};

export const App: React.FC = () => {
  const user = useAppStore((s) => s.user);
  const openTabs = useAppStore((s) => s.openTabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user) {
      queryClient.clear();
    }
  }, [user, queryClient]);

  if (!user) {
    return <LoginScreen />;
  }

  return (
    <MainLayout>
      {openTabs.map((tab) => (
        <div key={tab.id} className={tab.id === activeTabId ? "h-full" : "hidden"}>
          {PAGE_BY_KEY[tab.key]}
        </div>
      ))}
    </MainLayout>
  );
};

export default App;
