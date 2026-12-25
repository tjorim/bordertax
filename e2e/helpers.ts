import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const LOCALES = ["en", "nl"] as const;
const THEMES = ["light", "dark"] as const;
export type Locale = (typeof LOCALES)[number];
export type Theme = (typeof THEMES)[number];

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

/**
 * Four of the eight locale, theme and viewport combinations. Every pair still occurs: each theme and each locale at
 * both widths, and each locale in both themes.
 */
export const COMBINATIONS = [
  { locale: "en", theme: "light", viewportName: "desktop" },
  { locale: "en", theme: "dark", viewportName: "mobile" },
  { locale: "nl", theme: "light", viewportName: "mobile" },
  { locale: "nl", theme: "dark", viewportName: "desktop" },
] as const satisfies { locale: Locale; theme: Theme; viewportName: keyof typeof VIEWPORTS }[];

export const viewportOf = (name: keyof typeof VIEWPORTS) => VIEWPORTS[name];

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Seed the locale and theme before the app boots (see src/theme.ts, vite.config.ts). */
export async function seedPreferences(page: Page, locale: Locale, theme: Theme) {
  await page.addInitScript(
    ({ locale, theme }) => {
      localStorage.setItem("PARAGLIDE_LOCALE", locale);
      localStorage.setItem("bt-theme", theme);
    },
    { locale, theme },
  );
}

export async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(
    violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      targets: v.nodes.map((n) => n.target.join(" ")),
    })),
  ).toEqual([]);
}
