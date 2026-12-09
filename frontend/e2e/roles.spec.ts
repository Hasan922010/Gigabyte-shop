import { test, expect, type Page } from "@playwright/test";

interface MockUser {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  phone: string;
  role: "ADMIN" | "CASHIER" | "WAREHOUSE";
  allowed_tabs: string[];
  is_active: boolean;
  is_superuser: boolean;
}

async function mockSession(page: Page, user: MockUser) {
  const requestedPaths: string[] = [];

  await page.route("**/api/v1/**", async (route) => {
    const url = new URL(route.request().url());
    requestedPaths.push(url.pathname);
    const json = (data: unknown, status = 200) =>
      route.fulfill({ status, contentType: "application/json", body: JSON.stringify(data) });

    const paged = (items: unknown[]) => json({ count: items.length, next: null, previous: null, results: items });

    if (url.pathname.endsWith("/auth/refresh/")) return json({ access: "test-token" });
    if (url.pathname.endsWith("/auth/me/")) return json(user);
    if (url.pathname.endsWith("/currency/current/")) return json({ shop_rate: "12800.00" });
    if (url.pathname.endsWith("/warehouse/warehouses/")) {
      return paged([{ id: 1, name: "Asosiy ombor", is_default: true }]);
    }
    if (url.pathname.endsWith("/warehouse/stock/")) {
      return paged([
        { id: 1, warehouse: 1, warehouse_name: "Asosiy ombor", product: 1, product_name: "SSD 1TB", product_sku: "SSD-1", quantity: 5 },
      ]);
    }
    if (url.pathname.endsWith("/products/items/")) {
      return paged([
        {
          id: 1,
          name: "SSD 1TB",
          sku: "SSD-1",
          barcode: "4780001",
          category: 1,
          category_name: "SSD",
          cost_price_usd: "40.00",
          selling_price_usd: "60.00",
          price_uzs: "768000",
          fixed_price_uzs: null,
          warranty_months: 12,
          has_serial_number: false,
          image_url: "",
        },
      ]);
    }
    if (url.pathname.endsWith("/sales/suppliers/")) {
      return paged([{ id: 1, full_name: "TechDist", phone: "+998901234567", debt_uzs: "0", debt_usd: "0" }]);
    }
    return paged([]);
  });

  await page.addInitScript((u) => {
    localStorage.setItem("gb_user", JSON.stringify(u));
  }, user);

  return requestedPaths;
}

test.describe("Rol ruxsatlari va UX himoyasi", () => {
  test("WAREHOUSE: Dashboard 403 so'rov yubormaydi va Kontragentlar faqat ta'minotchini ko'rsatadi", async ({ page }) => {
    const paths = await mockSession(page, {
      id: 2,
      username: "omborchi",
      first_name: "Ali",
      last_name: "",
      phone: "",
      role: "WAREHOUSE",
      allowed_tabs: [],
      is_active: true,
      is_superuser: false,
    });

    await page.goto("/");
    await expect(page.getByRole("button", { name: /Joriy do'kon kursi/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /\+ Tezkor Savdo/i })).toHaveCount(0);
    expect(paths.some((p) => p.includes("/sales/receipts/") || p.includes("/sales/shifts/") || p.includes("/sales/customers/"))).toBe(false);

    await page.getByRole("button", { name: "Kontragentlar" }).first().click();
    await expect(page.getByRole("gridcell", { name: "TechDist", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Hisob-kitob" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "O'chirish" })).toHaveCount(0);
  });

  test("CASHIER: Dashboard tannarxni yashiradi", async ({ page }) => {
    await mockSession(page, {
      id: 3,
      username: "kassir",
      first_name: "Vali",
      last_name: "",
      phone: "",
      role: "CASHIER",
      allowed_tabs: [],
      is_active: true,
      is_superuser: false,
    });

    await page.goto("/");
    const stockCard = page.getByRole("button", { name: /Ombor qoldig'i/i });
    await expect(stockCard).toBeVisible();
    await expect(stockCard).not.toContainText("200");
    await stockCard.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog")).not.toContainText("Tannarx");
  });

  test("Dashboard'siz maxsus profil bo'sh ekran ko'rmaydi va yagona tabda X tugmasi chiqmaydi", async ({ page }) => {
    await mockSession(page, {
      id: 4,
      username: "posonly",
      first_name: "Sardor",
      last_name: "",
      phone: "",
      role: "CASHIER",
      allowed_tabs: ["pos"],
      is_active: true,
      is_superuser: false,
    });

    await page.goto("/");
    await expect(page.getByPlaceholder(/Tovar nomi, artikul/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /tabini yopish/i })).toHaveCount(0);
  });
});
