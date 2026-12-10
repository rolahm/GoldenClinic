import type { Metadata } from "next";
import { Cormorant_Garamond, El_Messiri, Frank_Ruhl_Libre, Geist, Heebo, IBM_Plex_Sans_Arabic } from "next/font/google";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { direction, routing } from "@/i18n/routing";
import "../globals.css";

const arabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const hebrew = Heebo({
  subsets: ["hebrew"],
  variable: "--font-hebrew",
  display: "swap",
});

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
});

// Arabic display face for the wordmark and page titles.
const arabicDisplay = El_Messiri({
  subsets: ["arabic"],
  variable: "--font-arabic-display",
  display: "swap",
});

// Hebrew display face for the wordmark and page titles.
const hebrewDisplay = Frank_Ruhl_Libre({
  subsets: ["hebrew"],
  variable: "--font-hebrew-display",
  display: "swap",
});

// Latin display face for the wordmark and page titles.
const serif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-serif",
  display: "swap",
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return { title: t("title"), description: t("description") };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();
  const clerk = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  const inner = <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>;
  const body = clerk ? <ClerkBoundary locale={locale}>{inner}</ClerkBoundary> : inner;

  return (
    <html
      lang={locale}
      dir={direction(locale)}
      className={`${arabic.variable} ${hebrew.variable} ${geist.variable} ${serif.variable} ${arabicDisplay.variable} ${hebrewDisplay.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">{body}</body>
    </html>
  );
}

async function ClerkBoundary({
  children,
  locale,
}: {
  children: React.ReactNode;
  locale: string;
}) {
  const { ClerkProvider } = await import("@clerk/nextjs");
  return (
    <ClerkProvider signInUrl={`/${locale}/sign-in`} signUpUrl={`/${locale}/sign-up`}>
      {children}
    </ClerkProvider>
  );
}
