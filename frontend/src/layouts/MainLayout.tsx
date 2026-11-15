import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  DollarSign,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Users,
  Wallet,
  Warehouse as WarehouseIcon,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { currencyApi, warehouseApi } from "../api/endpoints";
import { useStoreSocket } from "../api/useStoreSocket";
import { ToastContainer } from "../components/ui/ToastContainer";
import { useAppStore } from "../store/useAppStore";
import type { TabKey } from "../types";
import { formatUzs } from "../utils/format";
import { USER_ROLE_LABELS, translateLabel } from "../utils/labels";

interface NavItem {
  key: TabKey;
  label: string;
  icon: React.ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  { key: "dashboard", label: "Bosh sahifa", icon: <LayoutDashboard className="h-4 w-4" /> },
  { key: "pos", label: "Savdo (POS)", icon: <ShoppingCart className="h-4 w-4" /> },
  { key: "products", label: "Tovarlar va S/N", icon: <Package className="h-4 w-4" /> },
  { key: "warehouse", label: "Ombor hujjatlari", icon: <WarehouseIcon className="h-4 w-4" /> },
  { key: "counterparties", label: "Kontragentlar", icon: <Handshake className="h-4 w-4" /> },
  { key: "finance", label: "Kassa va Nasiya", icon: <Wallet className="h-4 w-4" /> },
  { key: "reports", label: "Hisobotlar", icon: <BarChart3 className="h-4 w-4" /> },
  { key: "currency", label: "Valyuta kursi", icon: <DollarSign className="h-4 w-4" /> },
  { key: "settings", label: "Sozlamalar", icon: <Settings className="h-4 w-4" /> },
];

const ADMIN_NAV_ITEM: NavItem = {
  key: "users",
  label: "Xodimlar",
  icon: <Users className="h-4 w-4" />,
};

export const MainLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useStoreSocket();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const user = useAppStore((s) => s.user);
  const logout = useAppStore((s) => s.logout);
  const openTabs = useAppStore((s) => s.openTabs);
  const activeTabId = useAppStore((s) => s.activeTabId);
  const openTab = useAppStore((s) => s.openTab);
  const closeTab = useAppStore((s) => s.closeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const shopRate = useAppStore((s) => s.shopRate);
  const setShopRate = useAppStore((s) => s.setShopRate);
  const activeWarehouseId = useAppStore((s) => s.activeWarehouseId);
  const setActiveWarehouseId = useAppStore((s) => s.setActiveWarehouseId);
  const wsConnected = useAppStore((s) => s.wsConnected);
  const appTitle = useAppStore((s) => s.settings.appTitle);
  const logoDataUrl = useAppStore((s) => s.settings.logoDataUrl);
  const isAdmin = Boolean(user?.is_superuser || user?.role === "ADMIN");
  const navItems = isAdmin ? [...NAV_ITEMS, ADMIN_NAV_ITEM] : NAV_ITEMS;

  const { data: rateData } = useQuery({
    queryKey: ["currency", "current"],
    queryFn: currencyApi.getCurrent,
    retry: false,
  });

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses"],
    queryFn: warehouseApi.warehouses,
  });

  useEffect(() => {
    if (rateData?.shop_rate) {
      setShopRate(Number(rateData.shop_rate));
    }
  }, [rateData, setShopRate]);

  useEffect(() => {
    if (!activeWarehouseId && warehouses.length > 0) {
      const def = warehouses.find((w) => w.is_default) ?? warehouses[0];
      setActiveWarehouseId(def.id);
    }
  }, [activeWarehouseId, warehouses, setActiveWarehouseId]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F4F5F7] md:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-[#1E40AF] focus:px-3 focus:py-1.5 focus:text-xs focus:font-semibold focus:text-white"
      >
        Asosiy tarkibga o&apos;tish
      </a>
      <ToastContainer />

      {/* Left Sidebar (Desktop) */}
      <aside className="hidden w-52 shrink-0 flex-col border-r border-slate-300 bg-white print:hidden md:flex">
        <div className="flex h-11 items-center gap-2 border-b border-slate-200 bg-[#F5C242] px-3">
          {logoDataUrl && (
            <img src={logoDataUrl} alt="Logo" className="h-6 w-6 shrink-0 rounded object-contain" />
          )}
          <span className="truncate font-bold text-slate-900">{appTitle || "Gigabayte"}</span>
        </div>
        <nav aria-label="Asosiy menyu" className="flex-1 space-y-0.5 p-2">
          {navItems.map((item) => {
            const active = activeTabId === item.key;
            return (
              <button
                key={item.key}
                onClick={() => openTab(item.key, item.label)}
                aria-current={active ? "page" : undefined}
                className={`flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                  active ? "bg-[#1E40AF] text-white shadow-xs" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="border-t border-slate-200 p-2.5 text-xs">
          <div className="mb-1.5 flex items-center justify-between text-slate-700">
            <span className="font-semibold">{user?.username}</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">
              {user?.is_superuser ? "Administrator" : user?.role ? translateLabel(USER_ROLE_LABELS, user.role) : ""}
            </span>
          </div>
          <button
            onClick={logout}
            className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-300 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" /> Chiqish
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top 1C Tabs Bar + Status */}
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-slate-300 bg-white px-2 print:hidden">
          <nav aria-label="Ochiq bo'limlar" className="flex items-center gap-1 overflow-x-auto">
            {openTabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  className={`flex items-center gap-1 rounded-t border px-1.5 py-1 text-xs font-medium ${
                    isActive
                      ? "border-b-0 border-slate-300 bg-[#F4F5F7] text-[#1E40AF]"
                      : "border-transparent bg-white text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <button
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setActiveTab(tab.id)}
                    className="whitespace-nowrap rounded px-1 py-0.5 focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                  >
                    {tab.title}
                  </button>
                  {tab.closable && (
                    <button
                      type="button"
                      aria-label={`${tab.title} tabini yopish`}
                      onClick={() => closeTab(tab.id)}
                      className="rounded p-0.5 hover:bg-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2 pl-2 text-xs">
            <select
              aria-label="Aktiv ombor"
              value={activeWarehouseId ?? ""}
              onChange={(e) => setActiveWarehouseId(Number(e.target.value))}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <div className="hidden rounded bg-amber-100 px-2 py-1 font-mono font-semibold text-amber-900 sm:block">
              $1 = {shopRate ? formatUzs(shopRate) : "—"}
            </div>
            <span
              title={wsConnected ? "Real-time ulangan" : "Real-time uzilgan"}
              aria-label={wsConnected ? "Real-time ulangan" : "Real-time uzilgan"}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                wsConnected ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
              }`}
            >
              {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden lg:inline">{wsConnected ? "Onlayn" : "Oflayn"}</span>
            </span>
          </div>
        </header>

        {/* Active Page Body */}
        <main id="main-content" className="flex-1 overflow-y-auto p-3 pb-20 md:pb-3">{children}</main>

        {/* Mobile Bottom Navigation */}
        <nav aria-label="Mobil menyu" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-300 bg-white print:hidden md:hidden">
          {navItems.slice(0, 4).map((item) => {
            const active = activeTabId === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  setMobileMenuOpen(false);
                  openTab(item.key, item.label);
                }}
                className={`flex flex-1 flex-col items-center py-2 text-[10px] ${
                  active ? "font-semibold text-[#1E40AF]" : "text-slate-700"
                }`}
              >
                {item.icon}
                <span className="mt-0.5 truncate">{item.label.split(" ")[0]}</span>
              </button>
            );
          })}
          <button
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex flex-1 flex-col items-center py-2 text-[10px] text-slate-700"
          >
            <Menu className="h-4 w-4" />
            <span className="mt-0.5">Menyu</span>
          </button>
        </nav>

        {/* Mobile Full Drawer */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-50 flex items-end bg-black/40 md:hidden"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full rounded-t-lg border-t border-slate-300 bg-white p-4 shadow-xl"
            >
              <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2 text-xs">
                <span className="font-bold text-slate-900">
                  {user?.username} ({user?.is_superuser ? "Administrator" : user?.role ? translateLabel(USER_ROLE_LABELS, user.role) : ""})
                </span>
                <span className="rounded bg-amber-100 px-2 py-0.5 font-mono font-semibold text-amber-900">
                  $1 = {shopRate ? formatUzs(shopRate) : "—"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {navItems.map((item) => (
                  <button
                    key={item.key}
                    onClick={() => {
                      openTab(item.key, item.label);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-2 rounded border px-3 py-2.5 text-xs font-medium ${
                      activeTabId === item.key
                        ? "border-[#1E40AF] bg-blue-50 text-[#1E40AF]"
                        : "border-slate-200 text-slate-700"
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={logout}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded border border-red-300 py-2 text-xs font-semibold text-red-700"
              >
                <LogOut className="h-3.5 w-3.5" /> Tizimdan chiqish
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
