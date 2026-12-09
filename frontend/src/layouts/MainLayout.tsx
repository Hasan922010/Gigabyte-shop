import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  DollarSign,
  Download,
  Handshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Trash2,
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
import { getAllowedTabs } from "../utils/permissions";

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
  { key: "finance", label: "Kassa va Nasiya", icon: <Wallet className="h-4 w-4" /> },
  { key: "counterparties", label: "Kontragentlar", icon: <Handshake className="h-4 w-4" /> },
  { key: "reports", label: "Hisobotlar", icon: <BarChart3 className="h-4 w-4" /> },
  { key: "currency", label: "Valyuta kursi", icon: <DollarSign className="h-4 w-4" /> },
  { key: "trash", label: "Karzina", icon: <Trash2 className="h-4 w-4" /> },
  { key: "settings", label: "Sozlamalar", icon: <Settings className="h-4 w-4" /> },
];

const ADMIN_NAV_ITEM: NavItem = {
  key: "users",
  label: "Xodimlar",
  icon: <Users className="h-4 w-4" />,
};

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const MainLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useStoreSocket();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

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
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const appTitle = settings.appTitle;
  const logoDataUrl = settings.logoDataUrl;
  const allowedTabs = getAllowedTabs(user);
  const navItems = [...NAV_ITEMS, ADMIN_NAV_ITEM].filter((item) =>
    allowedTabs.includes(item.key)
  );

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

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const primaryMobileNav = navItems.slice(0, 4);
  const isMoreTabActive = !primaryMobileNav.some((i) => i.key === activeTabId);
  const visibleOpenTabs = openTabs.filter((tab) => allowedTabs.includes(tab.key));

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#F4F5F7] md:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-[#1E40AF] focus:px-3 focus:py-1.5 focus:text-xs focus:font-semibold focus:text-white"
      >
        Asosiy tarkibga o&apos;tish
      </a>
      <ToastContainer />

      {/* Left Sidebar (Desktop) */}
      <aside className="hidden w-52 shrink-0 flex-col border-r border-slate-300 bg-white print:hidden md:flex">
        <div className="flex h-11 items-center gap-2 border-b border-slate-200 bg-white px-3">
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
        {/* Top App Bar (Mobile native header + Desktop 1C Tabs Bar) */}
        <header className="flex min-h-[3.25rem] shrink-0 items-center justify-between border-b border-slate-200 bg-white/95 px-3 pt-[env(safe-area-inset-top)] shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur-sm print:hidden md:h-11 md:min-h-0 md:border-slate-300 md:bg-white md:px-2 md:pt-0 md:shadow-none">
          {/* Mobile App Title + Live Rate */}
          <div className="flex min-w-0 items-center gap-2 py-1.5 md:hidden">
            {logoDataUrl ? (
              <img src={logoDataUrl} alt="Logo" className="h-8 w-8 shrink-0 rounded-xl object-contain" />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1E40AF] text-xs font-bold text-white shadow-xs">
                {(appTitle || "G")[0]}
              </span>
            )}
            <div className="min-w-0 leading-tight">
              <h1 className="truncate text-sm font-bold text-slate-900">
                {openTabs.find((t) => t.id === activeTabId)?.title ?? (appTitle || "Gigabayte")}
              </h1>
              {shopRate > 0 && (
                <p className="truncate font-mono text-[10px] font-semibold text-[#1E40AF]">
                  $1 = {formatUzs(shopRate)}
                </p>
              )}
            </div>
          </div>

          {/* Desktop 1C Tabs */}
          <nav aria-label="Ochiq bo'limlar" className="no-scrollbar hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto md:flex">
            {visibleOpenTabs.map((tab) => {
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
                  {tab.closable && visibleOpenTabs.length > 1 && (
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

          <div className="flex shrink-0 items-center gap-1.5 pl-2 text-xs md:gap-2">
            <select
              aria-label="Aktiv ombor"
              value={activeWarehouseId ?? ""}
              onChange={(e) => setActiveWarehouseId(Number(e.target.value))}
              className="compact-control max-w-[118px] truncate rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-800 md:max-w-none md:rounded md:border-slate-300 md:bg-white md:py-1"
            >
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <div className="hidden rounded bg-blue-50 px-2 py-1 font-mono font-semibold text-[#1E40AF] sm:block">
              $1 = {shopRate ? formatUzs(shopRate) : "—"}
            </div>
            <span
              role="status"
              title={wsConnected ? "Real-time ulangan" : "Real-time uzilgan"}
              aria-label={wsConnected ? "Real-time ulangan" : "Real-time uzilgan"}
              className={`inline-flex items-center gap-1 rounded-full p-1.5 text-[11px] font-medium md:px-2 md:py-1 ${
                wsConnected ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
              }`}
            >
              {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              <span className="hidden lg:inline">{wsConnected ? "Onlayn" : "Oflayn"}</span>
            </span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mobil menyu va profil"
              aria-expanded={mobileMenuOpen}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1E40AF] text-xs font-bold text-white shadow-xs active:scale-95 md:hidden"
            >
              {(user?.first_name || user?.username || "U")[0].toUpperCase()}
            </button>
          </div>
        </header>

        {/* Active Page Body */}
        <main
          id="main-content"
          className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden p-2.5 pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:p-3 md:pb-3"
        >
          {children}
        </main>

        {/* Mobile App Bottom Tab Bar */}
        <nav
          aria-label="Mobil menyu"
          className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white/95 px-1.5 pb-[calc(0.25rem+env(safe-area-inset-bottom))] pt-1 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur-md print:hidden md:hidden"
        >
          {primaryMobileNav.map((item) => {
            const active = activeTabId === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  setMobileMenuOpen(false);
                  openTab(item.key, item.label);
                }}
                className={`flex min-h-[48px] flex-1 flex-col items-center justify-center rounded-xl py-1 text-[10px] transition-transform active:scale-95 ${
                  active ? "font-bold text-[#1E40AF]" : "font-medium text-slate-500"
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                    active ? "bg-blue-100/80 text-[#1E40AF]" : ""
                  }`}
                >
                  {item.icon}
                </span>
                <span className="mt-0.5 max-w-full truncate px-0.5">{item.label.split(" ")[0]}</span>
              </button>
            );
          })}
          <button
            type="button"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className={`flex min-h-[48px] flex-1 flex-col items-center justify-center rounded-xl py-1 text-[10px] transition-transform active:scale-95 ${
              mobileMenuOpen || isMoreTabActive ? "font-bold text-[#1E40AF]" : "font-medium text-slate-500"
            }`}
          >
            <span
              className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                mobileMenuOpen || isMoreTabActive ? "bg-blue-100/80 text-[#1E40AF]" : ""
              }`}
            >
              <Menu className="h-4 w-4" />
            </span>
            <span className="mt-0.5">Menyu</span>
          </button>
        </nav>

        {/* Mobile App Profile & Launcher Sheet */}
        {mobileMenuOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ilova menyusi"
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-50 flex items-end bg-black/50 backdrop-blur-[1px] md:hidden"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="animate-sheet-up max-h-[88dvh] w-full overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2.5 shadow-2xl"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300" />
              <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1E40AF] text-sm font-bold text-white">
                    {(user?.first_name || user?.username || "U")[0].toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {user?.first_name ? `${user.first_name} ${user.last_name}`.trim() : user?.username}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      @{user?.username} •{" "}
                      {user?.is_superuser
                        ? "Administrator"
                        : user?.role
                          ? translateLabel(USER_ROLE_LABELS, user.role)
                          : ""}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-blue-50 px-2 py-1 font-mono text-[11px] font-semibold text-[#1E40AF]">
                  $1 = {shopRate ? formatUzs(shopRate) : "—"}
                </span>
              </div>

              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-600">Tema:</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({ theme: settings.theme === "dark" ? "light" : "dark" })
                    }
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800"
                  >
                    {settings.theme === "dark" ? "Yorug'" : "Qorong'i"}
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-medium text-slate-600">Shrift:</span>
                  {(
                    [
                      ["sm", "A-"],
                      ["md", "A"],
                      ["lg", "A+"],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateSettings({ uiFontSize: val })}
                      className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                        settings.uiFontSize === val
                          ? "bg-[#1E40AF] text-white"
                          : "border border-slate-300 bg-slate-50 text-slate-700"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {navItems.map((item) => {
                  const active = activeTabId === item.key;
                  return (
                    <button
                      key={item.key}
                      onClick={() => {
                        openTab(item.key, item.label);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-center text-[11px] font-semibold transition-transform active:scale-95 ${
                        active
                          ? "border-[#1E40AF] bg-blue-50 text-[#1E40AF]"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                          active ? "bg-[#1E40AF] text-white" : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {item.icon}
                      </span>
                      <span className="line-clamp-2 leading-tight">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              {installPrompt && (
                <button
                  type="button"
                  onClick={async () => {
                    await installPrompt.prompt();
                    await installPrompt.userChoice;
                    setInstallPrompt(null);
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1E40AF] py-2.5 text-xs font-bold text-white shadow-xs active:scale-[0.99]"
                >
                  <Download className="h-4 w-4" /> Ilovani telefonga o&apos;rnatish
                </button>
              )}
              <button
                onClick={logout}
                className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 py-2.5 text-xs font-bold text-red-700 active:scale-[0.99]"
              >
                <LogOut className="h-4 w-4" /> Tizimdan chiqish
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
