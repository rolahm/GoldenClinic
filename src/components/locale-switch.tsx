"use client";

import { ChevronDown, Globe } from "lucide-react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useLocale } from "next-intl";
import { useSearchParams } from "next/navigation";
import { routing, type AppLocale } from "@/i18n/routing";

const names: Record<AppLocale, string> = {
  ar: "العربية",
  he: "עברית",
  en: "English",
};

export function LocaleSwitch({ label }: { label: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const query = search.toString();
  return (
    <label className="relative inline-flex h-10 items-center gap-2 rounded-full border border-line bg-card ps-3 text-sm font-medium shadow-soft transition hover:border-gold-bright/70">
      <Globe className="size-4 shrink-0 text-gold" aria-hidden />
      <span className="sr-only">{label}</span>
      <select
        className="h-full appearance-none bg-transparent pe-9 outline-none"
        value={locale}
        onChange={(event) => {
          const next = event.target.value as AppLocale;
          router.replace(query ? `${pathname}?${query}` : pathname, { locale: next });
        }}
      >
        {routing.locales.map((item) => (
          <option key={item} value={item}>
            {names[item]}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute end-3 size-4 text-muted" aria-hidden />
    </label>
  );
}
