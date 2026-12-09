# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: roles.spec.ts >> Rol ruxsatlari va UX himoyasi >> Hisob-kitob va Nasiya to'lovi modallari mobil (390x844) WCAG 2.2 AA dan o'tadi
- Location: frontend/e2e/roles.spec.ts:138:3

# Error details

```
Error: Nasiya to'lovi modal (dark)

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "color-contrast: .space-y-2 > .md\\:overflow-hidden.md\\:shadow-xs.md\\:border > .space-y-2\\.5.md\\:hidden > .shadow-\\[0_1px_3px_rgba\\(15\\,23\\,42\\,0\\.04\\)\\].active\\:bg-slate-50.p-3\\.5 > .items-start.gap-2\\.5.justify-between > .text-right.shrink-0 > .text-\\[13px\\].text-\\[\\#1E40AF\\].font-bold",
+ ]
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - link "Asosiy tarkibga o'tish" [ref=e4] [cursor=pointer]:
    - /url: "#main-content"
  - generic [ref=e5]:
    - banner [ref=e6]:
      - generic [ref=e7]:
        - generic [ref=e8]: G
        - generic [ref=e9]:
          - heading "Kassa va Nasiya" [level=1] [ref=e10]
          - paragraph [ref=e11]: $1 = 12 800 so'm
      - generic [ref=e12]:
        - combobox "Aktiv ombor" [ref=e13]:
          - option "Asosiy ombor" [selected]
        - status "Real-time uzilgan" [ref=e14]
        - button "Mobil menyu va profil" [ref=e22]: A
    - main [ref=e23]:
      - generic [ref=e25]:
        - generic [ref=e26]:
          - heading "Kassa smenasi" [level=2] [ref=e27]
          - generic [ref=e28]:
            - textbox "Boshlang'ich naqd" [ref=e29]: "0"
            - button "Smenani ochish" [ref=e30]
        - generic [ref=e31]:
          - generic [ref=e32]:
            - generic [ref=e33]:
              - button "Bo'limlar" [ref=e34]
              - heading "Mijozlar va Nasiya" [level=3] [ref=e37]
            - button "Yangi mijoz" [ref=e38]
          - generic [ref=e40]:
            - generic [ref=e41]:
              - generic [ref=e42]:
                - generic [ref=e43]: "Jami: 1 ta"
                - combobox "Saralash maydoni" [ref=e45]:
                  - option "Saralash" [selected]
                  - option "Mijoz"
                  - option "Telefon"
                  - option "Qarz (UZS)"
                  - option "To'lov / Amallar"
              - generic [ref=e46]:
                - generic [ref=e47]:
                  - generic [ref=e48]: Qarzdor Mijoz
                  - generic [ref=e50]:
                    - paragraph [ref=e51]: Qarz (UZS)
                    - generic [ref=e52]: 150 000 so'm
                - generic [ref=e53]:
                  - generic [ref=e54]:
                    - paragraph [ref=e55]: Telefon
                    - generic [ref=e56]: "+998901112233"
                  - generic [ref=e57]:
                    - paragraph [ref=e58]: To'lov / Amallar
                    - generic [ref=e60]:
                      - button "To'lash" [ref=e61]
                      - button "Mijozni tahrirlash" [ref=e62]
                      - button "Mijozni o'chirish" [ref=e66]
            - generic [ref=e70]:
              - generic [ref=e71]: "Jami: 1 ta"
              - combobox "Sahifadagi qatorlar soni" [ref=e73]:
                - option "25"
                - option "50" [selected]
                - option "100"
                - option "Barchasi"
        - dialog "Qarzdor Mijoz — Nasiya to'lovi" [ref=e74]:
          - generic [ref=e75]:
            - generic [ref=e77]:
              - heading "Qarzdor Mijoz — Nasiya to'lovi" [level=2] [ref=e78]
              - button "Oynani yopish" [ref=e79]
            - generic [ref=e84]:
              - generic [ref=e85]:
                - generic [ref=e86]: To'lov summasi (UZS)
                - textbox "To'lov summasi (UZS)" [active] [ref=e87]: 150 000
              - generic [ref=e88]:
                - button "Bekor" [ref=e89]
                - button "Qabul qilish" [ref=e90]
    - navigation "Mobil menyu" [ref=e91]:
      - button "Bosh" [ref=e92]
      - button "Savdo" [ref=e100]
      - button "Tovarlar" [ref=e107]
      - button "Ombor" [ref=e114]
      - button "Menyu" [ref=e120]
```

# Test source

```ts
  59  |     }
  60  |     if (url.pathname.endsWith("/sales/customers/")) {
  61  |       return paged([{ id: 1, full_name: "Qarzdor Mijoz", phone: "+998901112233", debt_uzs: "150000" }]);
  62  |     }
  63  |     return paged([]);
  64  |   });
  65  | 
  66  |   await page.addInitScript((u) => {
  67  |     localStorage.setItem("gb_user", JSON.stringify(u));
  68  |   }, user);
  69  | 
  70  |   return requestedPaths;
  71  | }
  72  | 
  73  | test.describe("Rol ruxsatlari va UX himoyasi", () => {
  74  |   test("WAREHOUSE: Dashboard 403 so'rov yubormaydi va Kontragentlar faqat ta'minotchini ko'rsatadi", async ({ page }) => {
  75  |     const paths = await mockSession(page, {
  76  |       id: 2,
  77  |       username: "omborchi",
  78  |       first_name: "Ali",
  79  |       last_name: "",
  80  |       phone: "",
  81  |       role: "WAREHOUSE",
  82  |       allowed_tabs: [],
  83  |       is_active: true,
  84  |       is_superuser: false,
  85  |     });
  86  | 
  87  |     await page.goto("/");
  88  |     await expect(page.getByRole("button", { name: /Joriy do'kon kursi/i })).toBeVisible();
  89  |     await expect(page.getByRole("button", { name: /\+ Tezkor Savdo/i })).toHaveCount(0);
  90  |     expect(paths.some((p) => p.includes("/sales/receipts/") || p.includes("/sales/shifts/") || p.includes("/sales/customers/"))).toBe(false);
  91  | 
  92  |     await page.getByRole("button", { name: "Kontragentlar" }).first().click();
  93  |     await expect(page.getByRole("gridcell", { name: "TechDist", exact: true })).toBeVisible();
  94  |     await expect(page.getByRole("button", { name: "Hisob-kitob" })).toHaveCount(0);
  95  |     await expect(page.getByRole("button", { name: "O'chirish" })).toHaveCount(0);
  96  |   });
  97  | 
  98  |   test("CASHIER: Dashboard tannarxni yashiradi", async ({ page }) => {
  99  |     await mockSession(page, {
  100 |       id: 3,
  101 |       username: "kassir",
  102 |       first_name: "Vali",
  103 |       last_name: "",
  104 |       phone: "",
  105 |       role: "CASHIER",
  106 |       allowed_tabs: [],
  107 |       is_active: true,
  108 |       is_superuser: false,
  109 |     });
  110 | 
  111 |     await page.goto("/");
  112 |     const stockCard = page.getByRole("button", { name: /Ombor qoldig'i/i });
  113 |     await expect(stockCard).toBeVisible();
  114 |     await expect(stockCard).not.toContainText("200");
  115 |     await stockCard.click();
  116 |     await expect(page.getByRole("dialog")).toBeVisible();
  117 |     await expect(page.getByRole("dialog")).not.toContainText("Tannarx");
  118 |   });
  119 | 
  120 |   test("Dashboard'siz maxsus profil bo'sh ekran ko'rmaydi va yagona tabda X tugmasi chiqmaydi", async ({ page }) => {
  121 |     await mockSession(page, {
  122 |       id: 4,
  123 |       username: "posonly",
  124 |       first_name: "Sardor",
  125 |       last_name: "",
  126 |       phone: "",
  127 |       role: "CASHIER",
  128 |       allowed_tabs: ["pos"],
  129 |       is_active: true,
  130 |       is_superuser: false,
  131 |     });
  132 | 
  133 |     await page.goto("/");
  134 |     await expect(page.getByPlaceholder(/Tovar nomi, artikul/i)).toBeVisible();
  135 |     await expect(page.getByRole("button", { name: /tabini yopish/i })).toHaveCount(0);
  136 |   });
  137 | 
  138 |   test("Hisob-kitob va Nasiya to'lovi modallari mobil (390x844) WCAG 2.2 AA dan o'tadi", async ({ page }) => {
  139 |     await page.setViewportSize({ width: 390, height: 844 });
  140 |     await mockSession(page, {
  141 |       id: 1,
  142 |       username: "admin",
  143 |       first_name: "Admin",
  144 |       last_name: "",
  145 |       phone: "",
  146 |       role: "ADMIN",
  147 |       allowed_tabs: [],
  148 |       is_active: true,
  149 |       is_superuser: true,
  150 |     });
  151 | 
  152 |     const checkAxe = async (ctx: string) => {
  153 |       const res = await new AxeBuilder({ page })
  154 |         .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
  155 |         .analyze();
  156 |       expect(
  157 |         res.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  158 |         ctx
> 159 |       ).toEqual([]);
      |         ^ Error: Nasiya to'lovi modal (dark)
  160 |     };
  161 | 
  162 |     await page.goto("/");
  163 |     // 1. Counterparties -> Hisob-kitob modal (Light & Dark)
  164 |     await page.getByRole("button", { name: "Mobil menyu va profil" }).click();
  165 |     await page.getByRole("dialog").getByRole("button", { name: "Kontragentlar" }).click();
  166 |     await page.getByRole("button", { name: "Hisob-kitob" }).first().click();
  167 |     await expect(page.getByRole("dialog")).toBeVisible();
  168 |     await checkAxe("Hisob-kitob modal (light)");
  169 |     await page.evaluate(() => document.documentElement.classList.add("dark"));
  170 |     await checkAxe("Hisob-kitob modal (dark)");
  171 |     await page.evaluate(() => document.documentElement.classList.remove("dark"));
  172 |     await page.getByRole("button", { name: "Oynani yopish" }).click();
  173 | 
  174 |     // 1b. Counterparties -> Ta'minotchilar -> Hisob-kitob modal (Light & Dark)
  175 |     await page.getByRole("button", { name: "Ta'minotchilar" }).click();
  176 |     await page.getByRole("button", { name: "Hisob-kitob" }).first().click();
  177 |     await expect(page.getByRole("dialog")).toBeVisible();
  178 |     await checkAxe("Ta'minotchi Hisob-kitob modal (light)");
  179 |     await page.evaluate(() => document.documentElement.classList.add("dark"));
  180 |     await checkAxe("Ta'minotchi Hisob-kitob modal (dark)");
  181 |     await page.evaluate(() => document.documentElement.classList.remove("dark"));
  182 |     await page.getByRole("button", { name: "Oynani yopish" }).click();
  183 | 
  184 |     // 2. Finance -> Mijozlar -> Nasiya to'lovi modal (Light & Dark)
  185 |     await page.getByRole("button", { name: "Mobil menyu va profil" }).click();
  186 |     await page.getByRole("dialog").getByRole("button", { name: "Kassa va Nasiya" }).click();
  187 |     await page.getByRole("button", { name: /Mijozlar/i }).first().click();
  188 |     await page.getByRole("button", { name: "To'lash", exact: true }).first().click();
  189 |     await expect(page.getByRole("dialog")).toBeVisible();
  190 |     await checkAxe("Nasiya to'lovi modal (light)");
  191 |     await page.evaluate(() => document.documentElement.classList.add("dark"));
  192 |     await checkAxe("Nasiya to'lovi modal (dark)");
  193 |   });
  194 | });
  195 | 
```