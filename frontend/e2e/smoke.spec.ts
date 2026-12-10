import { test, expect } from "@playwright/test";

test.describe("Gigabayte ERP & POS — E2E Smoke", () => {
  test("Dashboard davr filtri, Tovarlar narx yorligi va POS filtrlari", async ({ page }) => {
    const username = process.env.E2E_USERNAME;
    const password = process.env.E2E_PASSWORD;
    test.skip(!username || !password, "E2E_USERNAME va E2E_PASSWORD talab qilinadi");

    await page.goto("/");
    await page.locator("#login-username").fill(username!);
    await page.locator("#login-password").fill(password!);
    await page.getByRole("button", { name: "Kirish" }).click();

    await expect(page.getByRole("heading", { name: "Boshqaruv paneli" })).toBeVisible({
      timeout: 15_000,
    });

    // Dashboard davr filtri (sukut bo'yicha "Bugun") va KPI modal
    const todayBtn = page.getByRole("button", { name: "Bugun" });
    const allBtn = page.getByRole("button", { name: "Barchasi" });
    await expect(todayBtn).toHaveAttribute("aria-pressed", "true");
    await expect(allBtn).toHaveAttribute("aria-pressed", "false");
    await allBtn.click();
    await expect(allBtn).toHaveAttribute("aria-pressed", "true");
    await todayBtn.click();
    await expect(todayBtn).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: /Savdolar/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    // Tovarlar: Narx yorligi modali
    await page.getByRole("button", { name: /Tovarlar/i }).first().click();
    await expect(page.getByRole("tab", { name: "Tovarlar" })).toBeVisible();
    const tagBtn = page.getByRole("button", { name: "Narx yorlig'ini chop etish" }).first();
    if (await tagBtn.isVisible()) {
      await tagBtn.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
    }

    // POS: Faqat borlar filtri
    await page.getByRole("button", { name: /Savdo \(POS\)/i }).first().click();
    const inStockBtn = page.getByRole("button", { name: "Faqat borlar" });
    await expect(inStockBtn).toBeVisible();
    await inStockBtn.click();
    await expect(inStockBtn).toHaveAttribute("aria-pressed", "true");
    await inStockBtn.click();
    await expect(inStockBtn).toHaveAttribute("aria-pressed", "false");
  });
});
