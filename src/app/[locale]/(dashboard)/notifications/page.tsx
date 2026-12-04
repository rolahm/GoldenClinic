import { Bell, Check, CheckCheck, ChevronRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getActor } from "@/lib/auth";
import { formatDate, formatTime } from "@/lib/time";
import { EmptyState, PageHeader, StatusBadge } from "@/components/bits";
import { btn, iconButtonClass } from "@/components/styles";
import { readNotificationsAction } from "@/server/lab-actions";
import { listNotifications } from "@/server/notifications";

export const instant = false;

export default async function NotificationsPage() {
  const actor = await getActor();
  const t = await getTranslations("lab");
  const locale = await getLocale();
  const zone = actor.activeClinic.timezone;
  const rows = await listNotifications(actor);
  const unread = rows.filter((row) => !row.readAt).length;

  return (
    <>
      <PageHeader title={t("notifications")} subtitle={unread > 0 ? t("unreadCount", { count: unread }) : undefined}>
        {unread > 0 ? (
          <form action={readNotificationsAction}>
            <button className={btn("ghost")}>
              <CheckCheck className="size-4" aria-hidden />
              {t("markAllRead")}
            </button>
          </form>
        ) : null}
      </PageHeader>

      {rows.length === 0 ? (
        <EmptyState icon={<Bell aria-hidden />} title={t("noNotifications")} />
      ) : (
        <ul className="overflow-hidden rounded-3xl border border-line bg-card shadow-soft">
          {rows.map((row) => (
            <li
              key={row.id}
              className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-4 last:border-b-0 sm:px-5 ${
                row.readAt ? "" : "bg-gold-soft/40"
              }`}
            >
              <span
                aria-hidden
                className={`size-2.5 shrink-0 rounded-full ${row.readAt ? "bg-transparent" : "bg-gold-bright"}`}
              />
              <div className="min-w-0 flex-1 basis-64">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                  {row.orderCode ? <bdi className="tabular">{row.orderCode}</bdi> : null}
                  {row.workType ? <span>· {t(`work.${row.workType}`)}</span> : null}
                  {row.patientName ? <span>· {row.patientName}</span> : null}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted">
                  {row.fromStatus ? (
                    <>
                      {t(`status.${row.fromStatus}`)}
                      <ChevronRight className="size-3.5 text-faint rtl:-scale-x-100" aria-hidden />
                    </>
                  ) : (
                    t("created")
                  )}
                  {row.toStatus ? <StatusBadge status={row.toStatus} label={t(`status.${row.toStatus}`)} /> : null}
                </p>
                {row.note ? <p className="mt-1 text-sm">{row.note}</p> : null}
                <p className="mt-1 text-xs text-muted">
                  <bdi className="tabular">{formatDate(row.createdAt, zone, locale)}</bdi>{" "}
                  <bdi className="tabular">{formatTime(row.createdAt, zone)}</bdi>
                  {row.changedByName ? ` · ${t("by", { name: row.changedByName })}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {row.readAt ? null : (
                  <form action={readNotificationsAction}>
                    <input type="hidden" name="notificationId" value={row.id} />
                    <button className={btn("quiet", "sm")}>
                      <Check className="size-3.5" aria-hidden />
                      {t("markRead")}
                    </button>
                  </form>
                )}
                {row.labOrderId ? (
                  <Link
                    href={`/lab/${row.labOrderId}`}
                    aria-label={t("openOrder")}
                    title={t("openOrder")}
                    className={iconButtonClass}
                  >
                    <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden />
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
