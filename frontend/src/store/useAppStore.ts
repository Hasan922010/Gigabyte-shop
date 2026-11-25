import { create } from "zustand";
import type { AppSettings, OpenTab, TabKey, User } from "../types";

export const UI_FONT_PX: Record<AppSettings["uiFontSize"], string> = {
  sm: "14px",
  md: "16px",
  lg: "18px",
  xl: "20px",
};

export function applyUiFontSize(size: AppSettings["uiFontSize"]): void {
  if (typeof document !== "undefined") {
    document.documentElement.style.fontSize = UI_FONT_PX[size] ?? "16px";
  }
}

export function applyTheme(theme: AppSettings["theme"]): void {
  if (typeof document === "undefined") return;
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  const isDark = theme === "dark" || (theme === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", isDark);
}

export const DEFAULT_SETTINGS: AppSettings = {
  appTitle: "Gigabayte",
  logoDataUrl: "",
  autoPrintReceipt: false,
  receiptWidthMm: "76",
  uiFontSize: "md",
  theme: "light",
  storeName: "GIGABAYTE",
  storeSubtitle: "Kompyuter va texnika savdosi",
  storePhone: "",
  storeAddress: "",
  sellerInfo: "",
  receiptFooter: "Xaridingiz uchun rahmat! Kafolat seriya raqami bo'yicha amal qiladi.",
};

// shortcut: stored per-browser in localStorage; move to backend StoreSettings table if multi-terminal sync is needed
function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem("gb_settings");
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface AppState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  activeWarehouseId: number | null;
  shopRate: number;
  wsConnected: boolean;
  openTabs: OpenTab[];
  activeTabId: string;
  settings: AppSettings;

  setAuth: (user: User, access: string, refresh: string) => void;
  setUser: (user: User) => void;
  logout: () => void;
  setActiveWarehouseId: (id: number) => void;
  setShopRate: (rate: number) => void;
  setWsConnected: (connected: boolean) => void;
  openTab: (key: TabKey, title: string) => void;
  closeTab: (id: string) => void;
  setActiveTab: (id: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
}

const DEFAULT_TAB: OpenTab = {
  id: "dashboard",
  key: "dashboard",
  title: "Bosh sahifa",
  closable: false,
};

export const useAppStore = create<AppState>((set) => ({
  user: (() => {
    try {
      const raw = localStorage.getItem("gb_user");
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  })(),
  accessToken: null,
  refreshToken: null,
  activeWarehouseId: null,
  shopRate: 0,
  wsConnected: false,
  openTabs: [DEFAULT_TAB],
  activeTabId: "dashboard",
  settings: loadSettings(),

  setAuth: (user, access, refresh = "") => {
    localStorage.setItem("gb_user", JSON.stringify(user));
    set({ user, accessToken: access, refreshToken: refresh || null });
  },

  setUser: (user) => {
    localStorage.setItem("gb_user", JSON.stringify(user));
    set({ user });
  },

  logout: () => {
    localStorage.removeItem("gb_user");
    localStorage.removeItem("gb_access");
    localStorage.removeItem("gb_refresh");
    fetch("/api/v1/auth/logout/", { method: "POST", credentials: "include" }).catch(() => { });
    set({
      user: null,
      accessToken: null,
      refreshToken: null,
      openTabs: [DEFAULT_TAB],
      activeTabId: "dashboard",
    });
  },

  setActiveWarehouseId: (id) => set({ activeWarehouseId: id }),
  setShopRate: (rate) => set({ shopRate: rate }),
  setWsConnected: (connected) => set({ wsConnected: connected }),

  openTab: (key, title) =>
    set((state) => {
      const existing = state.openTabs.find((t) => t.id === key);
      if (existing) {
        return { activeTabId: existing.id };
      }
      const next: OpenTab = { id: key, key, title, closable: true };
      return {
        openTabs: [...state.openTabs, next],
        activeTabId: next.id,
      };
    }),

  closeTab: (id) =>
    set((state) => {
      const filtered = state.openTabs.filter((t) => t.id !== id || !t.closable);
      const nextActive =
        state.activeTabId === id
          ? filtered[filtered.length - 1]?.id ?? "dashboard"
          : state.activeTabId;
      return { openTabs: filtered, activeTabId: nextActive };
    }),

  setActiveTab: (id) => set({ activeTabId: id }),

  updateSettings: (patch) =>
    set((state) => {
      const next = { ...state.settings, ...patch };
      localStorage.setItem("gb_settings", JSON.stringify(next));
      return { settings: next };
    }),
}));

