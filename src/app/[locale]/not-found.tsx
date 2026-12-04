import { SearchX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { EmptyState } from "@/components/bits";
import { btn } from "@/components/styles";

export default async function NotFound() {
  const t = await getTranslations("errors");
  const common = await getTranslations("common");
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-md">
        <EmptyState icon={<SearchX aria-hidden />} title={t("not_found")}>
          <Link className={btn("primary")} href="/calendar">
            {common("calendar")}
          </Link>
        </EmptyState>
      </div>
    </main>
  );
}
