import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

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
      return paged([{ id: 1, full_name: "TechDist", phone: "+998901234567", debt_uzs: "50000", debt_usd: "10.00" }]);
    }
    if (url.pathname.endsWith("/sales/customers/")) {
      return paged([{ id: 1, full_name: "Qarzdor Mijoz", phone: "+998901112233", debt_uzs: "150000" }]);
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

  test("Hisob-kitob va Nasiya to'lovi modallari mobil (390x844) WCAG 2.2 AA dan o'tadi", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockSession(page, {
      id: 1,
      username: "admin",
      first_name: "Admin",
      last_name: "",
      phone: "",
      role: "ADMIN",
      allowed_tabs: [],
      is_active: true,
      is_superuser: true,
    });

    const checkAxe = async (ctx: string) => {
      const res = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
        ctx
      ).toEqual([]);
    };

    await page.goto("/");
    // 1. Counterparties -> Hisob-kitob modal (Light & Dark)
    await page.getByRole("button", { name: "Mobil menyu va profil" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Kontragentlar" }).click();
    await page.getByRole("button", { name: "Hisob-kitob" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await checkAxe("Hisob-kitob modal (light)");
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await checkAxe("Hisob-kitob modal (dark)");
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await page.getByRole("button", { name: "Oynani yopish" }).click();

    // 1b. Counterparties -> Ta'minotchilar -> Hisob-kitob modal (Light & Dark)
    await page.getByRole("button", { name: "Ta'minotchilar" }).click();
    await page.getByRole("button", { name: "Hisob-kitob" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await checkAxe("Ta'minotchi Hisob-kitob modal (light)");
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await checkAxe("Ta'minotchi Hisob-kitob modal (dark)");
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await page.getByRole("button", { name: "Oynani yopish" }).click();

    // 2. Finance -> Mijozlar -> Nasiya to'lovi modal (Light & Dark)
    await page.getByRole("button", { name: "Mobil menyu va profil" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Kassa va Nasiya" }).click();
    await page.getByRole("button", { name: /Mijozlar/i }).first().click();
    await page.getByRole("button", { name: "To'lash", exact: true }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await checkAxe("Nasiya to'lovi modal (light)");
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await checkAxe("Nasiya to'lovi modal (dark)");
  });
});
