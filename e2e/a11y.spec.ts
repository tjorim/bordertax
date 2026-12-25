import { expect, test } from "@playwright/test";
import {
  expectNoAxeViolations,
  COMBINATIONS,
  seedPreferences,
  viewportOf,
  type Locale,
} from "./helpers";

const ROUTES: Record<Locale, string[]> = {
  en: ["/", "/reference", "/reference/salary-split", "/reference/pension"],
  nl: ["/", "/naslagwerk", "/naslagwerk/salary-split", "/naslagwerk/pensioen"],
};

for (const { locale, theme, viewportName } of COMBINATIONS) {
  test.describe(`${locale} · ${theme} · ${viewportName}`, () => {
    test.use({ viewport: viewportOf(viewportName) });

    for (const route of ROUTES[locale]) {
      test(`axe: ${route}`, async ({ page }) => {
        await seedPreferences(page, locale, theme);
        await page.goto(route);
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.getByRole("heading").first()).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }
  });
}
