import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BrandMark } from "@/components/brand";
import { Shell } from "@/components/shell";
import { getActor } from "@/lib/auth";

export const instant = false;

export default async function DashboardLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("common");
  return (
    <Suspense
      fallback={
        <div className="grid min-h-dvh place-items-center">
          <div className="grid animate-pulse justify-items-center gap-3">
            <BrandMark size="lg" />
            <p className="text-sm text-muted">{t("loading")}</p>
          </div>
        </div>
      }
    >
      <Authed>{children}</Authed>
    </Suspense>
  );
}

async function Authed({ children }: { children: React.ReactNode }) {
  const actor = await getActor();
  return <Shell actor={actor}>{children}</Shell>;
}
