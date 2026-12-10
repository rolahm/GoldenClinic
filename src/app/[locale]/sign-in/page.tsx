import { Suspense, type ReactNode } from "react";
import { ChevronRight, CircleAlert, Sparkles, Stethoscope } from "lucide-react";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { allowsDevLogin, clerkConfigured } from "@/lib/auth";
import { jobOf } from "@/lib/permissions";
import { Avatar } from "@/components/bits";
import { BrandMark } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { devSignIn } from "@/server/actions";
import { listDevAccounts } from "@/server/staff";

export const instant = false;

export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  await connection();
  const t = await getTranslations("common");
  const errors = await getTranslations("errors");
  const error = (await searchParams).error;
  const code = Array.isArray(error) ? error[0] : error;

  if (clerkConfigured()) {
    const { SignIn } = await import("@clerk/nextjs");
    return (
      <Frame>
        <div className="grid justify-items-center">
          {/* Every step stays on this one address: the page is not a catch-all route. */}
          <SignIn routing="hash" />
        </div>
      </Frame>
    );
  }

  if (!allowsDevLogin()) {
    return (
      <Frame>
        <p className="rounded-2xl bg-sunken p-4 text-sm text-muted">{t("noClerk")}</p>
      </Frame>
    );
  }

  const accounts = await listDevAccounts();
  return (
    <Frame>
      <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">{t("signIn")}</h1>
      <p className="mt-2 text-muted">{t("chooseAccount")}</p>
      {code ? (
        <p
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden />
          {errors(code as "forbidden")}
        </p>
      ) : null}
      <div className="mt-6 grid gap-3">
        {accounts.map((account) => {
          const { job, works } = jobOf(account.role, account.departmentKind);
          return (
            <form key={account.userId} action={devSignIn}>
              <input type="hidden" name="userId" value={account.userId} />
              <button className="group flex w-full items-center gap-4 rounded-2xl border border-line bg-card p-4 text-start shadow-soft transition hover:-translate-y-0.5 hover:border-gold-bright hover:shadow-lift">
                <Avatar name={account.name} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{account.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {works ? `${t(job)} · ${t(works)}` : t(job)}
                  </span>
                </span>
                <ChevronRight
                  className="size-5 shrink-0 text-faint transition group-hover:text-gold rtl:-scale-x-100"
                  aria-hidden
                />
              </button>
            </form>
          );
        })}
      </div>
      <p className="mt-6 text-xs leading-relaxed text-faint">{t("devHint")}</p>
    </Frame>
  );
}

async function Frame({ children }: { children: ReactNode }) {
  const t = await getTranslations("common");
  const meta = await getTranslations("meta");
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="hidden flex-col justify-between bg-ink bg-[radial-gradient(700px_420px_at_20%_0%,rgb(205_164_82/0.32),transparent_70%),radial-gradient(540px_380px_at_90%_100%,rgb(178_85_112/0.12),transparent_70%)] p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <BrandMark />
          <p className="font-display text-2xl font-semibold">{meta("title")}</p>
        </div>
        <div>
          <p className="max-w-md bg-linear-to-br from-[#f3d994] via-[#e3bd6b] to-[#c49a45] bg-clip-text font-display text-5xl leading-[1.15] font-semibold text-transparent">{meta("title")}</p>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-[#cfc2ae]">{meta("description")}</p>
          <div className="mt-8 flex flex-wrap gap-2 text-sm font-semibold">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2">
              <Stethoscope className="size-4 text-[#9fd3e3]" aria-hidden />
              {t("dental")}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2">
              <Sparkles className="size-4 text-[#f0b4c4]" aria-hidden />
              {t("aesthetic")}
            </span>
          </div>
        </div>
        <span aria-hidden />
      </section>
      <section className="flex flex-col p-6 sm:p-10">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 lg:invisible">
            <BrandMark size="sm" />
            <p className="font-display text-xl font-semibold">{meta("title")}</p>
          </div>
          <Suspense>
            <LocaleSwitch label={t("language")} />
          </Suspense>
        </div>
        <div className="mx-auto grid w-full max-w-md flex-1 content-center py-10">
          <div>{children}</div>
        </div>
      </section>
    </main>
  );
}
