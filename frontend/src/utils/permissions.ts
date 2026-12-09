import type { TabKey, User, UserRole } from "../types";

export const ALL_TAB_OPTIONS: Array<{ key: TabKey; label: string }> = [
  { key: "dashboard", label: "Bosh sahifa" },
  { key: "pos", label: "Savdo (POS)" },
  { key: "products", label: "Tovarlar va narxlar" },
  { key: "warehouse", label: "Ombor hujjatlari" },
  { key: "counterparties", label: "Kontragentlar" },
  { key: "finance", label: "Kassa va Nasiya" },
  { key: "reports", label: "Hisobotlar" },
  { key: "currency", label: "Valyuta kursi" },
  { key: "settings", label: "Sozlamalar" },
];

export const TAB_LABELS: Record<TabKey, string> = {
  ...Object.fromEntries(ALL_TAB_OPTIONS.map((t) => [t.key, t.label])),
  users: "Xodimlar",
  trash: "Karzina",
} as Record<TabKey, string>;

export const DEFAULT_ROLE_TABS: Record<UserRole, TabKey[]> = {
  ADMIN: [
    "dashboard",
    "pos",
    "products",
    "warehouse",
    "counterparties",
    "finance",
    "reports",
    "currency",
    "users",
    "trash",
    "settings",
  ],
  CASHIER: ["dashboard", "pos", "products", "counterparties", "finance"],
  WAREHOUSE: ["dashboard", "products", "warehouse", "counterparties"],
};

export function getAllowedTabs(user: User | null): TabKey[] {
  if (!user) return [];
  if (user.is_superuser || user.role === "ADMIN") {
    return DEFAULT_ROLE_TABS.ADMIN;
  }
  if (Array.isArray(user.allowed_tabs) && user.allowed_tabs.length > 0) {
    return user.allowed_tabs;
  }
  return DEFAULT_ROLE_TABS[user.role] ?? ["dashboard"];
}
