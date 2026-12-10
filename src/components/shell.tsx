import type { ReactNode } from "react";
import {
  Bell,
  CalendarDays,
  FlaskConical,
  LogOut,
  Menu,
  Tags,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { clerkConfigured, type Actor } from "@/lib/auth";
import { canSeeLab } from "@/lib/lab";
import {
  canManageCatalog,
  canManageStaff,
  canSeeClinic,
  canSeeMoney,
  canSeeRevenue,
  jobOf,
} from "@/lib/permissions";
import { Avatar } from "@/components/bits";
import { BrandMark } from "@/components/brand";
import { ClinicSwitch } from "@/components/clinic-switch";
import { LocaleSwitch } from "@/components/locale-switch";
import { NavLink } from "@/components/nav-link";
import { Sheet } from "@/components/sheet";
import { btn } from "@/components/styles";
import { devSignOut } from "@/server/actions";
import { countUnreadNotifications } from "@/server/notifications";

export async function Shell({ actor, children }: { actor: Actor; children: ReactNode }) {
  const t = await getTranslations("common");
  const lab = await getTranslations("lab");
  const unread = await countUnreadNotifications(actor);
  const links: { href: string; label: string; icon: ReactNode }[] = [];
  // A lab coordinator works with the lab orders only.
  if (canSeeClinic(actor)) {
    links.push(
      { href: "/calendar", label: t("calendar"), icon: <CalendarDays aria-hidden /> },
      { href: "/patients", label: t("patients"), icon: <Users aria-hidden /> },
    );
  }
  if (canSeeMoney(actor)) links.push({ href: "/unpaid", label: t("unpaid"), icon: <Wallet aria-hidden /> });
  if (canSeeRevenue(actor)) links.push({ href: "/revenue", label: t("revenue"), icon: <TrendingUp aria-hidden /> });
  if (canManageCatalog(actor)) links.push({ href: "/catalog", label: t("catalog"), icon: <Tags aria-hidden /> });
  if (canManageStaff(actor)) links.push({ href: "/staff", label: t("staff"), icon: <UserCog aria-hidden /> });
  // The lab comes last: it is the least used part for now.
  if (canSeeLab(actor)) links.push({ href: "/lab", label: lab("nav"), icon: <FlaskConical aria-hidden /> });

  const { job, works } = jobOf(actor.role, actor.departmentKind);
  const role = works ? `${t(job)} · ${t(works)}` : t(job);
  const tabs = links.slice(0, 4);
  const overflow = links.slice(4);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-e border-white/5 bg-ink bg-[radial-gradient(520px_280px_at_50%_-80px,rgb(205_164_82/0.26),transparent_70%),radial-gradient(420px_320px_at_0%_110%,rgb(178_85_112/0.1),transparent_70%)] p-4 text-white lg:flex">
        <div className="flex items-center gap-3 px-2 pt-2">
          {actor.organizationLogoUrl ? (
            <div className="min-w-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- small owner-uploaded file */}
              <img
                src={actor.organizationLogoUrl}
                alt={actor.organizationName}
                className="h-16 w-auto max-w-full rounded-xl object-contain"
              />
              <p className="mt-1.5 truncate px-1 text-xs text-[#b9aa93]">{actor.activeClinic.name}</p>
            </div>
          ) : (
            <>
              <BrandMark />
              <div className="min-w-0">
                <p className="truncate bg-linear-to-br from-[#f3d994] to-[#cda452] bg-clip-text font-display text-xl leading-tight font-semibold text-transparent">{actor.organizationName}</p>
                <p className="truncate text-xs text-[#b9aa93]">{actor.activeClinic.name}</p>
              </div>
            </>
          )}
        </div>
        <nav className="mt-8 grid gap-1">
          {links.map((link) => (
            <NavLink key={link.href} {...link} variant="side" />
          ))}
        </nav>
        <div className="mt-auto flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3">
          <Avatar name={actor.name} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{actor.name}</p>
            <p className="truncate text-xs text-[#b9aa93]">{role}</p>
          </div>
          <SignOut
            label={t("signOut")}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-[#cfc2ae] transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="size-[18px] rtl:-scale-x-100" aria-hidden />
          </SignOut>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line/70 bg-background/80 px-4 py-3 backdrop-blur-xl lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 lg:hidden">
            {actor.organizationLogoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element -- small owner-uploaded file */
              <img
                src={actor.organizationLogoUrl}
                alt={actor.organizationName}
                className="h-9 w-auto max-w-44 rounded-lg object-contain"
              />
            ) : (
              <>
                <BrandMark size="sm" />
                <p className="truncate font-display text-lg font-semibold">{actor.organizationName}</p>
              </>
            )}
          </div>
          <p className="hidden text-sm text-muted lg:block">
            {t("welcome")} <span className="font-semibold text-foreground">{actor.name}</span>
          </p>
          <div className="ms-auto flex items-center gap-2">
            <Link
              href="/notifications"
              aria-label={unread > 0 ? `${lab("notifications")} (${unread})` : lab("notifications")}
              title={lab("notifications")}
              className="relative grid size-10 shrink-0 place-items-center rounded-full border border-line bg-card text-muted transition hover:border-gold-bright/70 hover:text-foreground"
            >
              <Bell className="size-[18px]" aria-hidden />
              {unread > 0 ? (
                <span className="tabular absolute -end-1 -top-1 grid min-w-5 place-items-center rounded-full bg-danger px-1 text-[11px] leading-5 font-semibold text-white">
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Link>
            <ClinicSwitch clinics={actor.clinics} activeId={actor.activeClinic.id} label={t("branch")} />
            <div className="hidden sm:block">
              <LocaleSwitch label={t("language")} />
            </div>
          </div>
        </header>
        <main className="animate-rise mx-auto grid w-full max-w-6xl gap-6 px-4 py-6 pb-28 lg:px-8 lg:py-8 lg:pb-12">
          {children}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-card/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        {tabs.map((link) => (
          <NavLink key={link.href} {...link} variant="tab" />
        ))}
        <Sheet
          title={actor.organizationName}
          description={actor.activeClinic.name}
          triggerClassName="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11px] font-semibold text-muted"
          trigger={
            <>
              <Menu className="size-5" aria-hidden />
              <span className="truncate">{t("more")}</span>
            </>
          }
        >
          <div className="grid gap-4">
            <div className="flex items-center gap-3 rounded-2xl bg-sunken p-3">
              <Avatar name={actor.name} />
              <div className="min-w-0">
                <p className="truncate font-semibold">{actor.name}</p>
                <p className="truncate text-sm text-muted">{role}</p>
              </div>
            </div>
            {overflow.length > 0 ? (
              <div className="grid gap-1">
                {overflow.map((link) => (
                  <NavLink key={link.href} {...link} variant="row" />
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <LocaleSwitch label={t("language")} />
              <SignOut label={t("signOut")} className={btn("ghost")}>
                <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />
                {t("signOut")}
              </SignOut>
            </div>
          </div>
        </Sheet>
      </nav>
    </div>
  );
}

async function SignOut({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  const button = (
    <button className={className} aria-label={label} title={label}>
      {children}
    </button>
  );
  if (clerkConfigured()) {
    const { SignOutButton } = await import("@clerk/nextjs");
    return <SignOutButton>{button}</SignOutButton>;
  }
  return (
    <form action={devSignOut} className="contents">
      {button}
    </form>
  );
}
