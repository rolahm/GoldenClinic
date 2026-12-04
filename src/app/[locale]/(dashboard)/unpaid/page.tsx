import { ChevronRight, CircleCheck, Phone, Users, Wallet } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getActor } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { canSeeMoney } from "@/lib/permissions";
import { formatDate } from "@/lib/time";
import { Avatar, EmptyState, Forbidden, PageHeader, Stat } from "@/components/bits";
import { btn, iconButtonClass } from "@/components/styles";
import { listUnpaid } from "@/server/ledger";

export const instant = false;

export default async function UnpaidPage() {
  const actor = await getActor();
  const t = await getTranslations("common");
  if (!canSeeMoney(actor)) return <Forbidden message={t("forbidden")} />;
  const locale = await getLocale();
  const rows = await listUnpaid(actor);
  const total = rows.reduce((sum, row) => sum + row.balance, 0);
  const price = (minor: number) => formatMoney(minor, actor.currency, locale);

  return (
    <>
      <PageHeader title={t("unpaid")} />

      <div className="grid gap-3 sm:grid-cols-2">
        <Stat label={t("outstanding")} value={price(total)} icon={<Wallet aria-hidden />} tone="danger" />
        <Stat label={t("debtors")} value={rows.length} icon={<Users aria-hidden />} />
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<CircleCheck aria-hidden />} title={t("empty")} />
      ) : (
        <ul className="overflow-hidden rounded-3xl border border-line bg-card shadow-soft">
          {rows.map((row) => {
            const share = total > 0 ? Math.max(4, (row.balance / rows[0].balance) * 100) : 0;
            return (
              <li key={row.id} className="border-b border-line px-4 py-4 last:border-b-0 sm:px-5">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                  <Link href={`/patients/${row.id}?tab=finance`} className="group flex min-w-0 flex-1 basis-56 items-center gap-3">
                    <Avatar name={row.fullName} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold group-hover:text-gold">{row.fullName}</span>
                      <span className="block truncate text-sm text-muted">
                        {t("lastVisit")}: {row.lastVisit ? formatDate(row.lastVisit, actor.activeClinic.timezone, locale) : "—"}
                      </span>
                    </span>
                  </Link>
                  <div className="ms-auto text-end">
                    <p className="tabular text-lg leading-tight font-semibold text-danger">{price(row.balance)}</p>
                    <p className="tabular text-xs text-muted">
                      {t("paid")} {price(row.payments)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <a href={`tel:${row.phone}`} className={btn("ghost", "sm")}>
                      <Phone className="size-3.5" aria-hidden />
                      <span dir="ltr">{row.phone}</span>
                    </a>
                    <Link
                      href={`/patients/${row.id}?tab=finance`}
                      aria-label={t("openFile")}
                      title={t("openFile")}
                      className={iconButtonClass}
                    >
                      <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden />
                    </Link>
                  </div>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
                  <div className="h-full rounded-full bg-danger/60" style={{ width: `${share}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
