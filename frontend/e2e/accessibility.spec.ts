import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoA11yViolations(page: Page, contextName: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const formatted = results.violations.map(
    (v) =>
      `[${v.impact ?? "unknown"}] ${v.id} (${v.help}) — ${v.nodes.length} ta element: ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(" "))
        .join(", ")}`
  );
  expect(formatted, `${contextName} sahifasida WCAG 2.2 AA xatolari topildi`).toEqual([]);
}

test.describe("Accessibility (WCAG 2.2 AA)", () => {
  test("Login ekrani WCAG 2.2 AA va klaviatura navigatsiyasi", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Gigabayte ERP/i })).toBeVisible();

    await expectNoA11yViolations(page, "Login ekrani");

    // Klaviatura orqali Tab tartibini tekshirish
    await page.locator("#login-username").focus();
    await expect(page.locator("#login-username")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#login-password")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Kirish" })).toBeFocused();
  });

  test("Ichki sahifalar va CardDetailModal WCAG 2.2 AA tekshiruvi", async ({ page }) => {
    const username = process.env.E2E_USERNAME;
    const password = process.env.E2E_PASSWORD;
    test.skip(
      !username || !password,
      "Ichki sahifalarni tekshirish uchun E2E_USERNAME va E2E_PASSWORD env o'zgaruvchilarini bering"
    );

    await page.goto("/");
    await page.locator("#login-username").fill(username!);
    await page.locator("#login-password").fill(password!);
    await page.getByRole("button", { name: "Kirish" }).click();

    await expect(page.getByRole("button", { name: /Joriy do'kon kursi/i })).toBeVisible({
      timeout: 15_000,
    });
    await expectNoA11yViolations(page, "Dashboard");

    // CardDetailModal ochish va Escape bilan yopish
    await page.getByRole("button", { name: /Joriy do'kon kursi/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expectNoA11yViolations(page, "CardDetailModal");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    // Asosiy bo'limlarni aylanib tekshirish (hard sleep yo'q — ko'rinadigan elementni kutish)
    const navTargets: Array<{ nav: RegExp; ready: RegExp }> = [
      { nav: /Tovarlar/i, ready: /Yangi tovar|Tovarlar/i },
      { nav: /Hisobotlar/i, ready: /Savdo hisoboti|Hisobotlar/i },
      { nav: /Savdo \(POS\)/i, ready: /To'lovga o'tish|Savat/i },
    ];
    for (const item of navTargets) {
      const navBtn = page.getByRole("button", { name: item.nav }).first();
      if (await navBtn.isVisible()) {
        await navBtn.click();
        await expect(page.getByText(item.ready).first()).toBeVisible();
        await expectNoA11yViolations(page, item.nav.source);
      }
    }
  });
});
