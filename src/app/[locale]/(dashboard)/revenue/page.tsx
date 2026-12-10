import { Building2, Check, Pencil, Plus, Receipt, Search, Sparkles, Stethoscope, Trash2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { getActor } from "@/lib/auth";
import { EXPENSE_CATEGORIES } from "@/lib/expenses";
import { formatMoney } from "@/lib/money";
import { canSeeRevenue } from "@/lib/permissions";
import { addDays, formatDay, formatLongDay, todayInZone, zonedLocalToUtc } from "@/lib/time";
import { Card, Chip, Forbidden, PageHeader, Segments, Stat } from "@/components/bits";
import { Sheet } from "@/components/sheet";
import { btn, controlClass, iconButtonClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { deleteExpenseAction, saveExpenseAction } from "@/server/expense-actions";
import { listExpenses } from "@/server/expenses";
import { listPayments, paymentDepartment } from "@/server/ledger";

export const instant = false;

const KINDS = ["dental", "aesthetic", "unallocated"] as const;
type Kind = (typeof KINDS)[number];

const bars: Record<Kind, string> = {
  dental: "bg-dental",
  aesthetic: "bg-aesthetic",
  unallocated: "bg-faint",
};

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

export default async function RevenuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await getActor();
  const t = await getTranslations("common");
  if (!canSeeRevenue(actor)) return <Forbidden message={t("forbidden")} />;
  const params = await searchParams;
  const locale = await getLocale();
  const zone = actor.activeClinic.timezone;
  const today = todayInZone(zone);
  const monthStart = `${today.slice(0, 8)}01`;
  const from = one(params.from) || monthStart;
  const to = one(params.to) || today;
  const start = zonedLocalToUtc(`${from}T00:00`, zone);
  const end = zonedLocalToUtc(`${addDays(to, 1)}T00:00`, zone);
  const payments = start && end ? await listPayments(actor, start, end) : [];
  const spent = await listExpenses(actor, from, to);
  const spentTotal = spent.reduce((sum, expense) => sum + expense.amountMinor, 0);
  const e = await getTranslations("expenses");
  const price = (minor: number) => formatMoney(minor, actor.currency, locale);

  const empty = (): Record<Kind, number> => ({ dental: 0, aesthetic: 0, unallocated: 0 });
  const byKind = empty();
  const byClinic = new Map(actor.clinics.map((clinic) => [clinic.id, empty()]));
  for (const payment of payments) {
    const kind = paymentDepartment(payment);
    byKind[kind] += payment.amountMinor;
    const clinic = byClinic.get(payment.clinicId) ?? empty();
    clinic[kind] += payment.amountMinor;
    byClinic.set(payment.clinicId, clinic);
  }
  const total = payments.reduce((sum, payment) => sum + payment.amountMinor, 0);
  type Expense = (typeof spent)[number];
  // One form for a new expense and for correcting one.
  const expenseForm = (expense?: Expense) => (
    <ActionForm action={saveExpenseAction} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="from" value={from} />
      <input type="hidden" name="to" value={to} />
      {expense ? <input type="hidden" name="expenseId" value={expense.id} /> : null}
      <Field label={e("what")} className="sm:col-span-2">
        <input
          className={controlClass}
          name="description"
          defaultValue={expense?.description ?? ""}
          placeholder={e("whatHint")}
          autoComplete="off"
          required
        />
      </Field>
      <Field label={t("amount")}>
        <input
          className={`${controlClass} tabular`}
          name="amount"
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          defaultValue={expense ? (expense.amountMinor / 100).toFixed(2) : ""}
          required
        />
      </Field>
      <Field label={t("date")}>
        <input className={controlClass} type="date" name="spentOn" defaultValue={expense?.spentOn ?? today} required />
      </Field>
      <Field label={e("category")}>
        <select className={controlClass} name="category" defaultValue={expense?.category ?? EXPENSE_CATEGORIES[0]}>
          {EXPENSE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {e(`categories.${category}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t("branch")}>
        <select className={controlClass} name="clinicId" defaultValue={expense?.clinicId ?? actor.activeClinic.id}>
          {actor.clinics.map((clinic) => (
            <option key={clinic.id} value={clinic.id}>
              {clinic.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={e("supplier")} className="sm:col-span-2">
        <input className={controlClass} name="supplier" defaultValue={expense?.supplier ?? ""} autoComplete="off" />
      </Field>
      <div className="sm:col-span-2">
        <SubmitButton
          label={t("save")}
          pendingLabel={t("saving")}
          icon={<Check className="size-4" aria-hidden />}
          className="w-full sm:w-auto"
        />
      </div>
    </ActionForm>
  );
  const presets = [
    { label: t("today"), from: today, to: today },
    { label: t("thisMonth"), from: monthStart, to: today },
    { label: t("last30"), from: addDays(today, -29), to: today },
  ];

  return (
    <>
      <PageHeader
        title={t("revenue")}
        subtitle={from === to ? formatLongDay(from, locale) : `${formatLongDay(from, locale)} – ${formatLongDay(to, locale)}`}
      />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <Segments
          label={t("date")}
          items={presets.map((preset) => ({
            href: `/revenue?from=${preset.from}&to=${preset.to}`,
            label: preset.label,
            active: preset.from === from && preset.to === to,
          }))}
        />
        <form className="flex flex-wrap items-end gap-2">
          <Field label={t("from")}>
            <input className={controlClass} type="date" name="from" defaultValue={from} />
          </Field>
          <Field label={t("to")}>
            <input className={controlClass} type="date" name="to" defaultValue={to} />
          </Field>
          <button className={btn("ghost")}>
            <Search className="size-4" aria-hidden />
            {t("search")}
          </button>
        </form>
      </div>

      <div className="grid gap-3 lg:grid-cols-4">
        <div className="rounded-2xl bg-ink bg-[radial-gradient(420px_200px_at_100%_0%,rgb(205_164_82/0.28),transparent_70%)] p-5 text-white shadow-lift lg:col-span-2">
          <p className="text-xs font-medium text-[#cfc2ae]">{t("collected")}</p>
          <p className="tabular mt-1 text-3xl leading-tight font-semibold text-[#f0cf88] sm:text-4xl">{price(total)}</p>
          <p className="mt-1 text-xs text-[#cfc2ae]">{t("paymentsCount", { count: payments.length })}</p>
        </div>
        <Stat label={t("dental")} value={price(byKind.dental)} icon={<Stethoscope aria-hidden />} tone="dental" />
        <Stat label={t("aesthetic")} value={price(byKind.aesthetic)} icon={<Sparkles aria-hidden />} tone="aesthetic" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {[...byClinic.entries()].map(([clinicId, amounts]) => {
          const sum = KINDS.reduce((value, kind) => value + amounts[kind], 0);
          return (
            <Card
              key={clinicId}
              title={actor.clinics.find((clinic) => clinic.id === clinicId)?.name ?? clinicId}
              icon={<Building2 aria-hidden />}
              action={<p className="tabular text-lg font-semibold">{price(sum)}</p>}
            >
              <ul className="grid gap-4">
                {KINDS.filter((kind) => kind !== "unallocated" || amounts.unallocated > 0).map((kind) => (
                  <li key={kind}>
                    <p className="flex justify-between gap-3 text-sm">
                      <span className="font-medium">{t(kind)}</span>
                      <span className="tabular text-muted">{price(amounts[kind])}</span>
                    </p>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
                      <div
                        className={`h-full rounded-full ${bars[kind]}`}
                        style={{ width: `${total > 0 ? (amounts[kind] / total) * 100 : 0}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>

      {/* A plain log of what was spent; it is not set against the revenue. */}
      <Card
        title={e("title")}
        icon={<Receipt aria-hidden />}
        action={
          <div className="flex flex-wrap items-center gap-3">
            <p className="tabular text-lg font-semibold">{price(spentTotal)}</p>
            <Sheet
              title={e("add")}
              triggerClassName={btn("soft", "sm")}
              trigger={
                <>
                  <Plus className="size-3.5" aria-hidden />
                  {e("add")}
                </>
              }
            >
              {expenseForm()}
            </Sheet>
          </div>
        }
      >
        {spent.length === 0 ? (
          <p className="text-sm text-muted">{e("empty")}</p>
        ) : (
          <ul className="-my-3 divide-y divide-line">
            {spent.map((expense) => (
              <li key={expense.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="truncate font-semibold">{expense.description}</p>
                  <p className="truncate text-sm text-muted">
                    {formatDay(expense.spentOn, locale)}
                    {expense.supplier ? ` · ${expense.supplier}` : ""}
                    {actor.clinics.length > 1
                      ? ` · ${actor.clinics.find((clinic) => clinic.id === expense.clinicId)?.name ?? ""}`
                      : ""}
                  </p>
                </div>
                <Chip>{e(`categories.${expense.category}`)}</Chip>
                <p className="tabular min-w-24 text-end font-semibold">{price(expense.amountMinor)}</p>
                <Sheet
                  title={e("edit")}
                  triggerLabel={e("edit")}
                  triggerClassName={iconButtonClass}
                  trigger={<Pencil className="size-4" aria-hidden />}
                >
                  <div className="grid gap-5">
                    {expenseForm(expense)}
                    <ActionForm action={deleteExpenseAction} className="border-t border-line pt-4">
                      <input type="hidden" name="from" value={from} />
                      <input type="hidden" name="to" value={to} />
                      <input type="hidden" name="expenseId" value={expense.id} />
                      <SubmitButton
                        label={e("delete")}
                        pendingLabel={t("saving")}
                        tone="danger"
                        size="sm"
                        icon={<Trash2 className="size-3.5" aria-hidden />}
                      />
                    </ActionForm>
                  </div>
                </Sheet>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
