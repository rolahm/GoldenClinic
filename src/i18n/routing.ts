import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["ar", "he", "en"],
  defaultLocale: "ar",
  localePrefix: "always",
});

export type AppLocale = (typeof routing.locales)[number];

export function direction(locale: string) {
  return locale === "en" ? "ltr" : "rtl";
}
