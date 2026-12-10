import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import {
  Banknote,
  Cake,
  CalendarDays,
  CalendarPlus,
  Camera,
  Check,
  CreditCard,
  IdCard,
  Landmark,
  ListChecks,
  Mic,
  NotebookPen,
  Package,
  Pencil,
  Phone,
  Plus,
  Receipt,
  Sparkles,
  Stethoscope,
  Trash2,
  Upload,
  Wallet,
} from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { getActor } from "@/lib/auth";
import { BOOK_EVENT, VISIT_EVENT } from "@/lib/calendar";
import { formatMoney, PRICE_EVENT, sessionsRemaining } from "@/lib/money";
import {
  canEditClinical,
  canEditOdontogram,
  canManageFrontDesk,
  canSeeClinic,
  canSeeClinicalRecord,
  canSeeMoney,
} from "@/lib/permissions";
import { formatDate, formatTime, formatWhen, toDatetimeLocalValue, todayInZone } from "@/lib/time";
import { PLAN_EVENT, type ToothStatus } from "@/lib/teeth";
import { Avatar, Card, Chip, DeptBadge, EmptyState, Segments, Stat, StatusBadge } from "@/components/bits";
import { AppointmentForm } from "@/components/appointment-form";
import { NoteForm } from "@/components/note-form";
import { PaymentFields } from "@/components/payment-fields";
import { PlanFields } from "@/components/plan-fields";
import { PriceFields } from "@/components/price-fields";
import { VisitFields } from "@/components/visit-fields";
import { Odontogram } from "@/components/odontogram";
import { OpenSheetButton, Sheet } from "@/components/sheet";
import { btn, controlClass, controlLargeClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { VoiceField } from "@/components/voice-field";
import {
  packageDeleteAction,
  packageEditAction,
  paymentAction,
  planAction,
  planBillAction,
  planStatusAction,
  planUnbillAction,
  priceAction,
  statusAction,
  savePatientAction,
  sellPackageAction,
  uploadPhotoAction,
  visitAction,
} from "@/server/actions";
import { listClinicians, listPatientVisits, packageUsage } from "@/server/appointments";
import { listCatalog } from "@/server/catalog";
import { listNotes, listPlans, listTeeth } from "@/server/clinical";
import { listPatientLedger, listPatientPackages, patientBalance, patientSettlement } from "@/server/ledger";
import { accessPatient, listPhotos } from "@/server/patients";
import { listRooms } from "@/server/rooms";

export const instant = false;

const METHODS = [
  ["cash", Banknote],
  ["card", CreditCard],
  ["transfer", Landmark],
] as const;

function ageOn(birth: string, today: string) {
  const [by, bm, bd] = birth.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  if (!by || !ty) return null;
  const age = ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
  return age >= 0 ? age : null;
}

export default async function PatientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const actor = await getActor();
  const patient = canSeeClinic(actor) ? await accessPatient(actor, id) : null;
  if (!patient) notFound();

  const locale = await getLocale();
  const t = await getTranslations("common");
  const zone = actor.activeClinic.timezone;
  const desk = canManageFrontDesk(actor);
  const money = canSeeMoney(actor);
  const [photos, packs, visits, teeth, notes, plans, catalog, balance, ledger, settlement] = await Promise.all([
    listPhotos(patient.id),
    listPatientPackages(actor, patient.id),
    listPatientVisits(actor, patient.id),
    listTeeth(patient.id),
    listNotes(patient.id),
    listPlans(actor, patient.id),
    listCatalog(actor),
    money ? patientBalance(actor, patient.id) : Promise.resolve(null),
    money ? listPatientLedger(actor, patient.id) : Promise.resolve([]),
    patientSettlement(actor, patient.id),
  ]);
  const charges = settlement.charges;
  const usage = await packageUsage(actor, packs.map((pack) => pack.id));
  // Who and where a visit can be booked, for the front desk booking from inside the file.
  const [clinicians, rooms] = desk ? await Promise.all([listClinicians(actor), listRooms(actor)]) : [[], []];
  const editTeeth = canEditOdontogram(actor);
  const noteKinds = (["dental", "aesthetic"] as const).filter((kind) =>
    canEditClinical(actor, kind),
  );

  // The clinical record is the dentist's; the front desk reads it to bill plan lines.
  const tabs = [
    "overview",
    ...(canSeeClinicalRecord(actor) ? ["clinical"] : []),
    "photos",
    ...(money ? ["finance"] : []),
  ];
  const asked = (await searchParams).tab;
  const wanted = Array.isArray(asked) ? asked[0] : asked;
  const tab = wanted && tabs.includes(wanted) ? wanted : "overview";
  const tabLabels: Record<string, string> = {
    overview: t("overview"),
    clinical: t("clinicalTab"),
    photos: t("photos"),
    finance: t("finance"),
  };

  const now = new Date();
  const today = todayInZone(zone);
  const current = visits.filter((visit) => todayInZone(zone, visit.startsAt) === today);
  const upcoming = visits.filter(
    (visit) =>
      !current.includes(visit) &&
      visit.startsAt >= now &&
      (visit.status === "confirmed" || visit.status === "postponed"),
  );
  const earlier = visits.filter((visit) => !current.includes(visit) && !upcoming.includes(visit)).reverse();
  // The next visit still to come, whether later today or on another day.
  const next =
    current.find((visit) => visit.startsAt >= now && (visit.status === "confirmed" || visit.status === "postponed")) ??
    upcoming[0];
  const arrived = visits.filter((visit) => visit.status === "arrived").length;
  // Dental and aesthetic visits are listed apart; a clinician sees their own department first.
  const visitKinds = (actor.departmentKind === "aesthetic"
    ? (["aesthetic", "dental"] as const)
    : (["dental", "aesthetic"] as const)
  )
    .map((kind) => ({ kind, of: (list: Visit[]) => list.filter((visit) => visit.departmentKind === kind) }))
    // What is still to come has its own card, so a department is listed once it has a visit today or behind it.
    .filter((section) => section.of(current).length + section.of(earlier).length > 0);
  // Packages that still have sessions to use, each with how many.
  const openPacks = packs
    .map((pack) => ({ ...pack, left: sessionsRemaining(pack.totalSessions, usage.get(pack.id) ?? 0) }))
    .filter((pack) => pack.left > 0);
  const sessionsLeft = openPacks.reduce((sum, pack) => sum + pack.left, 0);
  const age = patient.birthDate ? ageOn(patient.birthDate, today) : null;
  const price = (minor: number) => formatMoney(minor, actor.currency, locale);

  const methodPicker = (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-muted">{t("method")}</legend>
      <div className="grid grid-cols-3 gap-2">
        {METHODS.map(([method, Icon]) => (
          <label
            key={method}
            className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-card text-sm font-semibold text-muted transition has-checked:border-gold-bright has-checked:bg-gold-soft has-checked:text-gold has-focus-visible:ring-4 has-focus-visible:ring-gold-bright/20"
          >
            <input type="radio" name="method" value={method} defaultChecked={method === "cash"} className="sr-only" />
            <Icon className="size-4" aria-hidden />
            {t(method)}
          </label>
        ))}
      </div>
    </fieldset>
  );

  const pencilClass =
    "grid size-7 shrink-0 place-items-center rounded-lg text-muted transition hover:bg-sunken hover:text-foreground";

  /** What is paid of a billed treatment and its price before it was changed for this patient; with `pencil`, a button to change it. */
  const paidOf = (
    charge: { id: string; amountMinor: number; listAmountMinor: number | null; paidMinor: number },
    pencil = false,
  ) => (
    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
      {t("paid")}
      <span className="tabular font-semibold text-foreground">
        {price(charge.paidMinor)} / {price(charge.amountMinor)}
      </span>
      {charge.listAmountMinor !== null ? (
        <>
          <span className="sr-only">{t("listPrice")}</span>
          <s className="tabular" title={t("listPrice")}>{price(charge.listAmountMinor)}</s>
        </>
      ) : null}
      {pencil ? (
        <OpenSheetButton event={PRICE_EVENT} detail={charge.id} label={t("editPrice")} className={pencilClass}>
          <Pencil className="size-3.5" aria-hidden />
        </OpenSheetButton>
      ) : null}
    </p>
  );

  /**
   * Second line of a visit: what it costs this patient and what is paid for it,
   * and marking today's visit as arrived.
   */
  const visitExtra = (visit: Visit) => {
    const charge = charges.find((item) => item.appointmentId === visit.id);
    const open = visit.status === "confirmed" || visit.status === "postponed";
    // Arrival is recorded by the desk of the branch the visit is booked at.
    const canArrive = open && desk && current.includes(visit) && visit.clinicId === actor.activeClinic.id;
    if (!money && !canArrive) return null;
    const left = charge ? charge.amountMinor - charge.paidMinor : 0;
    // Until the patient arrives, the visit carries its price: the list price, or one agreed with this patient.
    const agreed = visit.priceMinor ?? visit.listPriceMinor;
    return (
      <div className="flex basis-full flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
        {charge ? (
          <>
            {paidOf(charge)}
            {left > 0 ? (
              <p className="tabular text-xs font-semibold text-danger">
                {t("remaining")} {price(left)}
              </p>
            ) : (
              <StatusBadge status="done" label={t("paidInFull")} />
            )}
          </>
        ) : (
          <>
            {visit.patientPackageId || !money || agreed === null ? (
              <p className="text-xs text-muted">{visit.patientPackageId ? t("packageSession") : ""}</p>
            ) : (
              <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                {t("price")}
                <span className="tabular font-semibold text-foreground">{price(agreed)}</span>
                {visit.priceMinor !== null && visit.listPriceMinor !== null && visit.listPriceMinor !== visit.priceMinor ? (
                  <>
                    <span className="sr-only">{t("listPrice")}</span>
                    <s className="tabular" title={t("listPrice")}>{price(visit.listPriceMinor)}</s>
                  </>
                ) : null}
              </p>
            )}
            {canArrive ? (
            <form action={statusAction}>
              <input type="hidden" name="appointmentId" value={visit.id} />
              <input type="hidden" name="returnTo" value={`/patients/${patient.id}`} />
              <input type="hidden" name="status" value="arrived" />
              <button className={btn("ok", "sm")}>
                <Check className="size-3.5" aria-hidden />
                {t("markArrived")}
              </button>
            </form>
            ) : null}
          </>
        )}
      </div>
    );
  };

  /** Pencil on a visit: opens the sheet that changes its status and its price for this patient. */
  const visitEdit = (visit: Visit) =>
    desk || money ? (
      <OpenSheetButton event={VISIT_EVENT} detail={visit.id} label={t("editVisit")} className={pencilClass}>
        <Pencil className="size-3.5" aria-hidden />
      </OpenSheetButton>
    ) : null;
  const visitOptions = visits.map((visit) => {
    const charge = charges.find((item) => item.appointmentId === visit.id);
    const list = charge ? (charge.listAmountMinor ?? charge.amountMinor) : visit.listPriceMinor;
    return {
      id: visit.id,
      title: visit.serviceName || t(visit.departmentKind),
      when: `${formatWhen(visit.startsAt, zone, locale)} · ${visit.clinicianName} · ${visit.clinicName}`,
      status: visit.status,
      startsAtLocal: toDatetimeLocalValue(visit.startsAt, zone),
      price: visit.patientPackageId ? null : charge ? charge.amountMinor : (visit.priceMinor ?? visit.listPriceMinor ?? 0),
      hint: [
        list === null ? "" : `${t("listPrice")} ${price(list)}`,
        charge ? `${t("paid")} ${price(charge.paidMinor)}` : "",
      ]
        .filter(Boolean)
        .join(" · "),
      canStatus: desk && visit.clinicId === actor.activeClinic.id,
    };
  });

  // The account in two lists: what was billed (with what is paid toward each), and the payments taken.
  const billed = ledger
    .filter((entry) => entry.type === "charge")
    .map((entry) => {
      const paidMinor = charges.find((item) => item.id === entry.id)?.paidMinor ?? 0;
      return {
        ...entry,
        kind: entry.departmentKind ?? entry.packageKind ?? entry.planKind,
        paidMinor,
        left: entry.amountMinor - paidMinor,
      };
    });
  const received = ledger.filter((entry) => entry.type === "payment");
  // The same account per department: what each one billed, and how much of that is paid.
  const billedByKind = (["dental", "aesthetic", "unallocated"] as const)
    .map((kind) => {
      const rows = billed.filter((row) => (row.kind ?? "unallocated") === kind);
      const charged = rows.reduce((sum, row) => sum + row.amountMinor, 0);
      const paid = rows.reduce((sum, row) => sum + row.paidMinor, 0);
      return { kind, charged, paid, left: charged - paid };
    })
    .filter((section) => section.charged > 0);

  // What a payment can be taken for: every charge still owed, under its department, oldest first.
  const payable = billed.filter(
    (row) => row.left > 0 && (row.appointmentId || row.treatmentPlanItemId || row.patientPackageId),
  );
  const payGroups = (["dental", "aesthetic", "unallocated"] as const)
    .map((kind) => ({
      label: t(kind),
      options: payable
        .filter((row) => (row.kind ?? "unallocated") === kind)
        .reverse()
        .map((row) => ({
          id: row.id,
          label: `${row.note || t("charge")} · ${formatDate(row.createdAt, zone, locale)} · ${t("remaining")} ${price(row.left)}`,
          left: row.left,
        })),
    }))
    .filter((group) => group.options.length > 0);
  // A session attended today and not yet paid is the likeliest thing being paid for; else the oldest debt.
  const payFirst =
    payable.find((row) => current.some((visit) => visit.id === row.appointmentId))?.id ??
    payable[payable.length - 1]?.id ??
    "";

  // A billed plan line can get another price for this patient: a discount, or an agreed price.
  // The sheet has no button of its own; the pencil on the line opens it.
  const priceGroups = (["dental", "aesthetic", "unallocated"] as const)
    .map((kind) => ({
      label: t(kind),
      options: billed
        .filter((row) => (row.kind ?? "unallocated") === kind)
        .map((row) => ({
          id: row.id,
          label: `${row.note || t("charge")} · ${formatDate(row.createdAt, zone, locale)} · ${price(row.amountMinor)}`,
          amount: row.amountMinor,
          hint: `${t("listPrice")} ${price(row.listAmountMinor ?? row.amountMinor)} · ${t("paid")} ${price(row.paidMinor)}`,
        })),
    }))
    .filter((group) => group.options.length > 0);
  const priceFirst =
    billed.find((row) => current.some((visit) => visit.id === row.appointmentId))?.id ?? billed[0]?.id ?? "";
  const pricing =
    money && balance && billed.length > 0 ? (
      <Sheet
        key="price"
        title={t("editPrice")}
        description={patient.fullName}
        openOn={PRICE_EVENT}
      >
        <ActionForm action={priceAction} className="grid gap-4">
          <input type="hidden" name="patientId" value={patient.id} />
          <input type="hidden" name="tab" value={tab} />
          {/* Remounted whenever the account changes, so it always starts from the prices as they are now. */}
          <PriceFields
            key={`${balance.charges}:${balance.payments}`}
            groups={priceGroups}
            initial={priceFirst}
            labels={{ target: t("treatment"), price: t("newPrice") }}
          />
          <p className="text-xs text-muted">{t("priceHint")}</p>
          <SubmitButton label={t("save")} pendingLabel={t("saving")} icon={<Check className="size-4" aria-hidden />} />
        </ActionForm>
      </Sheet>
    ) : null;

  // Every payment is for one treatment, so there is nothing to pay once all of them are settled.
  const payment =
    money && balance && payable.length > 0 ? (
      <Sheet
        key="pay"
        title={t("payment")}
        description={`${patient.fullName} · ${t("due")} ${price(balance.balance)}`}
        triggerClassName={btn("primary")}
        trigger={
          <>
            <Banknote className="size-4" aria-hidden />
            {t("payment")}
          </>
        }
      >
        <ActionForm action={paymentAction} className="grid gap-4">
          <input type="hidden" name="patientId" value={patient.id} />
          <input type="hidden" name="tab" value={tab} />
          {/* Remounted whenever the account changes, so it never keeps a charge that is already settled. */}
          <PaymentFields
            key={`${balance.charges}:${balance.payments}`}
            groups={payGroups}
            initial={payFirst}
            labels={{ target: t("paymentTarget"), amount: t("amount") }}
          />
          {methodPicker}
          <Field label={t("notes")}>
            <input className={controlClass} name="note" />
          </Field>
          <SubmitButton label={t("payment")} pendingLabel={t("saving")} icon={<Check className="size-4" aria-hidden />} />
        </ActionForm>
      </Sheet>
    ) : null;

  return (
    <>
      <section className="rounded-3xl border border-line bg-card p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={patient.fullName} size="lg" />
          <div className="min-w-0 flex-1 basis-40">
            <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight lg:text-4xl">{patient.fullName}</h1>
            <div className="mt-2 flex flex-wrap gap-2">
              <a href={`tel:${patient.phone}`} title={t("call")} className="transition hover:brightness-95">
                <Chip icon={<Phone aria-hidden />}>
                  <span dir="ltr">{patient.phone}</span>
                </Chip>
              </a>
              {patient.nationalId ? (
                <Chip icon={<IdCard aria-hidden />}>
                  <span dir="ltr">{patient.nationalId}</span>
                </Chip>
              ) : null}
              {age !== null ? <Chip icon={<Cake aria-hidden />}>{t("age", { count: age })}</Chip> : null}
              {patient.gender === "female" || patient.gender === "male" ? <Chip>{t(patient.gender)}</Chip> : null}
            </div>
            {patient.notes ? <p className="mt-3 max-w-prose text-sm whitespace-pre-wrap text-muted">{patient.notes}</p> : null}
          </div>
          {desk ? (
            <div className="flex flex-wrap gap-2">
              <Sheet
                title={t("book")}
                description={patient.fullName}
                openOn={BOOK_EVENT}
                triggerClassName={btn("primary")}
                trigger={
                  <>
                    <CalendarPlus className="size-4" aria-hidden />
                    {t("book")}
                  </>
                }
              >
                <AppointmentForm
                  ownFile
                  patients={[{ id: patient.id, fullName: patient.fullName, phone: patient.phone }]}
                  defaultPatientId={patient.id}
                  clinicians={clinicians
                    .filter((item) => item.clinicId === actor.activeClinic.id)
                    .map((item) => ({
                      membershipId: item.membershipId,
                      name: item.name,
                      title: item.title,
                      treats: item.treats,
                    }))}
                  rooms={rooms
                    .filter((room) => room.clinicId === actor.activeClinic.id)
                    .map((room) => ({ id: room.id, name: room.name, departmentKind: room.departmentKind }))}
                  services={catalog.services
                    .filter((service) => service.active)
                    .map((service) => ({
                      id: service.id,
                      name: service.name,
                      departmentKind: service.departmentKind,
                      durationMinutes: service.durationMinutes,
                      priceMinor: service.priceMinor,
                    }))}
                  packs={packs.map((pack) => ({
                    id: pack.id,
                    patientId: patient.id,
                    name: pack.name,
                    departmentKind: pack.departmentKind,
                    total: pack.totalSessions,
                    remaining: sessionsRemaining(pack.totalSessions, usage.get(pack.id) ?? 0),
                    durationMinutes: pack.durationMinutes,
                  }))}
                  defaultDay={today}
                  returnView="day"
                />
              </Sheet>
              <Sheet
                title={t("editPatient")}
                triggerClassName={btn("ghost")}
                trigger={
                  <>
                    <Pencil className="size-4" aria-hidden />
                    {t("edit")}
                  </>
                }
              >
                <ActionForm action={savePatientAction} className="grid gap-4 sm:grid-cols-2">
                  <input type="hidden" name="patientId" value={patient.id} />
                  <Field label={t("name")}><input className={controlClass} name="fullName" defaultValue={patient.fullName} required /></Field>
                  <Field label={t("phone")}><input className={controlClass} name="phone" type="tel" dir="ltr" defaultValue={patient.phone} required /></Field>
                  <Field label={t("nationalId")}><input className={controlClass} name="nationalId" dir="ltr" defaultValue={patient.nationalId} /></Field>
                  <Field label={t("birthDate")}><input className={controlClass} type="date" name="birthDate" defaultValue={patient.birthDate ?? ""} /></Field>
                  <Field label={t("gender")}>
                    <select className={controlClass} name="gender" defaultValue={patient.gender ?? ""}>
                      <option value="">{t("unspecified")}</option>
                      <option value="female">{t("female")}</option>
                      <option value="male">{t("male")}</option>
                    </select>
                  </Field>
                  <Field label={t("notes")} className="sm:col-span-2">
                    <VoiceField name="notes" multiline rows={3} defaultValue={patient.notes} />
                  </Field>
                  <div className="sm:col-span-2">
                    <SubmitButton label={t("save")} pendingLabel={t("saving")} className="w-full sm:w-auto" />
                  </div>
                </ActionForm>
              </Sheet>
            </div>
          ) : null}
        </div>
      </section>

      <div className={`grid grid-cols-2 gap-3 ${money ? "lg:grid-cols-4" : ""}`}>
        {money && balance ? (
          <div
            className={`col-span-2 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-ink bg-[radial-gradient(420px_200px_at_100%_0%,rgb(205_164_82/0.28),transparent_70%)] p-5 text-white shadow-lift ${
              packs.length === 0 ? "lg:col-span-3" : ""
            }`}
          >
            <div>
              <p className="text-xs font-medium text-[#cfc2ae]">{t("due")}</p>
              <p className={`tabular text-3xl leading-tight font-semibold ${balance.balance > 0 ? "text-[#f0cf88]" : ""}`}>
                {price(balance.balance)}
              </p>
              {billedByKind.length === 0 ? (
                <p className="tabular mt-1 text-xs text-[#cfc2ae]">
                  {t("charges")} {price(balance.charges)} · {t("paid")} {price(balance.payments)}
                </p>
              ) : null}
            </div>
            {payment}
            {billedByKind.length > 0 ? (
              <table className="tabular w-full basis-full border-t border-white/10 text-xs whitespace-nowrap">
                <thead>
                  <tr className="text-[#cfc2ae] *:pt-3 *:pb-1 *:font-medium">
                    <th scope="col" className="text-start">{t("department")}</th>
                    <th scope="col" className="text-end">{t("charges")}</th>
                    <th scope="col" className="text-end">{t("paid")}</th>
                    <th scope="col" className="text-end">{t("remaining")}</th>
                  </tr>
                </thead>
                <tbody>
                  {billedByKind.map((section) => (
                    <tr key={section.kind} className="*:py-1 last:*:pb-2">
                      <th scope="row" className="text-start font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            aria-hidden
                            className={`size-2 rounded-full ${
                              section.kind === "dental"
                                ? "bg-[#9fd3e3]"
                                : section.kind === "aesthetic"
                                  ? "bg-[#f0b4c4]"
                                  : "bg-[#cfc2ae]"
                            }`}
                          />
                          {t(section.kind)}
                        </span>
                      </th>
                      <td className="text-end">{price(section.charged)}</td>
                      <td className="text-end">{price(section.paid)}</td>
                      <td className={`text-end font-semibold ${section.left > 0 ? "text-[#f0cf88]" : "text-[#cfc2ae]"}`}>
                        {price(section.left)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-white/10 font-semibold *:pt-2">
                    <th scope="row" className="text-start">{t("grandTotal")}</th>
                    <td className="text-end">{price(balance.charges)}</td>
                    <td className="text-end">{price(balance.payments)}</td>
                    <td className={`text-end ${balance.balance > 0 ? "text-[#f0cf88]" : ""}`}>{price(balance.balance)}</td>
                  </tr>
                </tfoot>
              </table>
            ) : null}
          </div>
        ) : null}
        {packs.length > 0 ? (
          <Stat label={t("packageSessionsLeft")} value={sessionsLeft} icon={<Package aria-hidden />}>
            {openPacks.length > 0 ? (
              <ul className="mt-1 grid gap-0.5 text-xs text-muted">
                {openPacks.map((pack) => (
                  <li key={pack.id} className="flex items-baseline justify-between gap-2">
                    <span className="truncate" title={pack.name}>{pack.name}</span>
                    <span className="tabular shrink-0 font-semibold text-foreground">
                      {t("leftOf", { left: pack.left, total: pack.totalSessions })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Stat>
        ) : null}
        {/* Without the packages tile, the visits tile fills the row on its own on a phone. */}
        <div className={`grid ${packs.length === 0 ? `col-span-2 ${money ? "lg:col-span-1" : ""}` : ""}`}>
          <Stat
            label={t("visits")}
            value={arrived}
            hint={next ? formatWhen(next.startsAt, zone, locale) : undefined}
            icon={<CalendarDays aria-hidden />}
            tone="ok"
          />
        </div>
      </div>

      {pricing}
      {desk || money ? (
        <Sheet key="visit" title={t("editVisit")} description={patient.fullName} openOn={VISIT_EVENT}>
          <ActionForm action={visitAction} className="grid gap-4">
            <input type="hidden" name="patientId" value={patient.id} />
            <input type="hidden" name="tab" value={tab} />
            {/* Remounted whenever a visit changes, so it never shows a status or a price that is out of date. */}
            <VisitFields
              key={visitOptions.map((visit) => `${visit.status}${visit.startsAtLocal}${visit.price}`).join()}
              visits={visitOptions}
              canPrice={money}
              labels={{
                status: t("status"),
                price: t("newPrice"),
                date: t("date"),
                packageSession: t("packageSession"),
                otherBranch: t("otherBranchVisit"),
                statuses: {
                  confirmed: t("confirmed"),
                  postponed: t("postponed"),
                  arrived: t("arrived"),
                  no_show: t("no_show"),
                  cancelled: t("cancelled"),
                },
              }}
            />
            <SubmitButton label={t("save")} pendingLabel={t("saving")} icon={<Check className="size-4" aria-hidden />} />
          </ActionForm>
        </Sheet>
      ) : null}

      <Segments
        label={patient.fullName}
        items={tabs.map((item) => ({
          href: item === "overview" ? `/patients/${patient.id}` : `/patients/${patient.id}?tab=${item}`,
          label: tabLabels[item],
          active: item === tab,
        }))}
      />

      {tab === "overview" ? (
        // What is still to come stands first, apart from the record: those visits can still move.
        // Under it, today's and past visits per department, then the packages across both.
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Card
            title={t("upcomingAppointments")}
            icon={<CalendarDays aria-hidden />}
            className="lg:col-span-2"
            action={<span className="tabular text-sm font-semibold text-faint">{upcoming.length}</span>}
          >
            {upcoming.length === 0 ? (
              <p className="text-sm text-muted">{t("noUpcoming")}</p>
            ) : (
              <VisitGroup visits={upcoming} zone={zone} locale={locale} label={t} extra={visitExtra} edit={visitEdit} wide />
            )}
          </Card>
          {visitKinds.map(({ kind, of }) => (
            <Card
              key={kind}
              title={`${t("visits")} · ${t(kind)}`}
              icon={kind === "dental" ? <Stethoscope aria-hidden /> : <Sparkles aria-hidden />}
              tone={kind}
              action={
                <span className="tabular text-sm font-semibold text-faint">{of(current).length + of(earlier).length}</span>
              }
            >
              <div className="grid gap-5">
                <VisitGroup title={t("today")} visits={of(current)} zone={zone} locale={locale} label={t} extra={visitExtra} edit={visitEdit} />
                <VisitGroup title={t("past")} visits={of(earlier)} zone={zone} locale={locale} label={t} extra={visitExtra} edit={visitEdit} />
              </div>
            </Card>
          ))}

          <Card
            title={t("packages")}
            icon={<Package aria-hidden />}
            className={visitKinds.length === 2 ? "lg:col-span-2" : ""}
            action={
              desk && money && catalog.packages.some((pack) => pack.active) ? (
                <Sheet
                  title={t("sell")}
                  description={patient.fullName}
                  triggerClassName={btn("soft", "sm")}
                  trigger={
                    <>
                      <Plus className="size-3.5" aria-hidden />
                      {t("sell")}
                    </>
                  }
                >
                  <ActionForm action={sellPackageAction} className="grid gap-4">
                    <input type="hidden" name="patientId" value={patient.id} />
                    <div className="grid gap-2">
                      {catalog.packages
                        .filter((pack) => pack.active)
                        .map((pack, index) => (
                          <label
                            key={pack.id}
                            className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3 transition has-checked:border-gold-bright has-checked:bg-gold-soft/60"
                          >
                            <input type="radio" name="packageId" value={pack.id} defaultChecked={index === 0} required />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold">{pack.name}</span>
                              <span className="text-sm text-muted">
                                {pack.sessionCount} {t("sessionsLabel")} · {t(pack.departmentKind)}
                              </span>
                            </span>
                            <span className="tabular font-semibold">{price(pack.priceMinor)}</span>
                          </label>
                        ))}
                    </div>
                    <SubmitButton label={t("sell")} pendingLabel={t("saving")} />
                  </ActionForm>
                </Sheet>
              ) : null
            }
          >
            {packs.length === 0 ? <p className="text-sm text-muted">{t("empty")}</p> : null}
            <ul className={`grid gap-3 ${visitKinds.length === 2 ? "sm:grid-cols-2 xl:grid-cols-3" : ""}`}>
              {packs.map((pack) => {
                const used = usage.get(pack.id) ?? 0;
                const left = sessionsRemaining(pack.totalSessions, used);
                const share = pack.totalSessions > 0 ? Math.min(100, (used / pack.totalSessions) * 100) : 0;
                return (
                  <li key={pack.id} className="rounded-2xl border border-line p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{pack.name}</p>
                        {money ? <p className="tabular text-sm text-muted">{price(pack.priceMinor)}</p> : null}
                      </div>
                      <div className="flex items-center gap-1">
                        <DeptBadge kind={pack.departmentKind} label={t(pack.departmentKind)} />
                        {money ? (
                          <Sheet
                            title={t("editPackage")}
                            description={`${patient.fullName} · ${pack.name}`}
                            triggerLabel={t("editPackage")}
                            triggerClassName={pencilClass}
                            trigger={<Pencil className="size-3.5" aria-hidden />}
                          >
                            <div className="grid gap-5">
                              <ActionForm action={packageEditAction} className="grid gap-4 sm:grid-cols-2">
                                <input type="hidden" name="patientId" value={patient.id} />
                                <input type="hidden" name="patientPackageId" value={pack.id} />
                                <Field label={t("newPrice")}>
                                  <input
                                    className={`${controlClass} tabular`}
                                    name="amount"
                                    inputMode="decimal"
                                    dir="ltr"
                                    autoComplete="off"
                                    defaultValue={(pack.priceMinor / 100).toFixed(2)}
                                    required
                                  />
                                </Field>
                                <Field label={t("sessionsLabel")}>
                                  <input
                                    className={`${controlClass} tabular`}
                                    name="sessions"
                                    type="number"
                                    min={Math.max(1, used)}
                                    dir="ltr"
                                    defaultValue={pack.totalSessions}
                                    required
                                  />
                                </Field>
                                <p className="text-xs text-muted sm:col-span-2">{t("priceHint")}</p>
                                <div className="sm:col-span-2">
                                  <SubmitButton
                                    label={t("save")}
                                    pendingLabel={t("saving")}
                                    icon={<Check className="size-4" aria-hidden />}
                                    className="w-full sm:w-auto"
                                  />
                                </div>
                              </ActionForm>
                              <ActionForm action={packageDeleteAction} className="grid gap-2 border-t border-line pt-4">
                                <input type="hidden" name="patientId" value={patient.id} />
                                <input type="hidden" name="patientPackageId" value={pack.id} />
                                <p className="text-xs text-muted">{t("deletePackageHint")}</p>
                                <div>
                                  <SubmitButton
                                    label={t("deletePackage")}
                                    pendingLabel={t("saving")}
                                    tone="danger"
                                    size="sm"
                                    icon={<Trash2 className="size-3.5" aria-hidden />}
                                  />
                                </div>
                              </ActionForm>
                            </div>
                          </Sheet>
                        ) : null}
                      </div>
                    </div>
                    <div
                      className="mt-3 h-2 overflow-hidden rounded-full bg-sunken"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={pack.totalSessions}
                      aria-valuenow={used}
                    >
                      <div
                        className="h-full rounded-full bg-linear-to-r from-[#dbb76c] to-[#c49a45] rtl:bg-linear-to-l"
                        style={{ width: `${share}%` }}
                      />
                    </div>
                    <p className="tabular mt-2 flex justify-between text-sm">
                      <span className="font-semibold">{t("sessionProgress", { used, total: pack.totalSessions })}</span>
                      <span className="text-muted">
                        {t("remaining")} {left}
                      </span>
                    </p>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      ) : null}

      {tab === "clinical" ? (
        <>
          <Card title={t("odontogram")} icon={<Stethoscope aria-hidden />}>
            <Odontogram
              patientId={patient.id}
              editable={editTeeth}
              initial={Object.fromEntries(
                teeth.map((tooth) => [tooth.toothFdi, { status: tooth.status as ToothStatus, note: tooth.note }]),
              )}
              planned={plans.flatMap((plan) =>
                plan.items.flatMap((item) =>
                  item.toothFdi
                    ? [{ toothFdi: item.toothFdi, name: item.serviceName || item.packageName || "", done: item.status === "done" }]
                    : [],
                ),
              )}
            />
          </Card>

          <Card
            title={t("treatmentPlan")}
            icon={<ListChecks aria-hidden />}
            action={
              editTeeth ? (
                <Sheet
                  openOn={PLAN_EVENT}
                  title={t("addPlanItem")}
                  description={patient.fullName}
                  triggerClassName={btn("soft", "sm")}
                  trigger={
                    <>
                      <Plus className="size-3.5" aria-hidden />
                      {t("addPlanItem")}
                    </>
                  }
                >
                  <ActionForm action={planAction} className="grid gap-4 sm:grid-cols-2">
                    <input type="hidden" name="patientId" value={patient.id} />
                    <input type="hidden" name="tab" value="clinical" />
                    <PlanFields
                      services={catalog.services.filter((service) => service.active && service.departmentKind === "dental")}
                      packages={catalog.packages.filter((pack) => pack.active && pack.departmentKind === "dental")}
                    />
                    <div className="sm:col-span-2">
                      <SubmitButton label={t("add")} pendingLabel={t("saving")} className="w-full sm:w-auto" />
                    </div>
                  </ActionForm>
                </Sheet>
              ) : null
            }
          >
            {plans.length === 0 ? <p className="text-sm text-muted">{t("empty")}</p> : null}
            <div className="grid gap-5">
              {/* The dentist's plans first; older plans of the other department stay readable under them. */}
              {[...plans]
                .sort((a, b) => Number(b.departmentKind === "dental") - Number(a.departmentKind === "dental"))
                .map((plan) => {
                const mine = noteKinds.includes(plan.departmentKind);
                const finished = plan.items.filter((item) => item.status === "done").length;
                return (
                  <div key={plan.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">{plan.title}</h3>
                      {plan.departmentKind === "dental" ? null : (
                        <DeptBadge kind={plan.departmentKind} label={t(plan.departmentKind)} />
                      )}
                    </div>
                    {/* How far the plan is: lines done out of all of them. */}
                    {plan.items.length > 0 ? (
                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden>
                          <div
                            className="h-full rounded-full bg-ok"
                            style={{ width: `${(finished / plan.items.length) * 100}%` }}
                          />
                        </div>
                        <p className="tabular shrink-0 text-xs font-medium text-muted">
                          {t("done")} {t("leftOf", { left: finished, total: plan.items.length })}
                        </p>
                      </div>
                    ) : null}
                    <ul className="mt-2 grid gap-2">
                      {plan.items.map((item) => {
                        const done = item.status === "done";
                        const box = `grid size-6 shrink-0 place-items-center rounded-full border-2 transition ${
                          done ? "border-ok bg-ok text-white" : "border-line bg-card text-transparent"
                        }`;
                        const name = item.serviceName || item.packageName || "";
                        const left = item.billedMinor === null ? 0 : item.billedMinor - item.paidMinor;
                        return (
                          <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-line px-3 py-2.5 text-sm">
                            {mine ? (
                              <form action={planStatusAction} className="flex">
                                <input type="hidden" name="patientId" value={patient.id} />
                                <input type="hidden" name="itemId" value={item.id} />
                                <input type="hidden" name="tab" value="clinical" />
                                <input type="hidden" name="status" value={done ? "planned" : "done"} />
                                <button
                                  className={`${box} hover:border-ok`}
                                  aria-label={t(done ? "planned" : "done")}
                                  title={t(done ? "planned" : "done")}
                                >
                                  <Check className="size-3.5" aria-hidden />
                                </button>
                              </form>
                            ) : (
                              <span className={box} aria-hidden>
                                <Check className="size-3.5" />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className={`block truncate font-medium ${done ? "text-muted line-through" : ""}`}>
                                {name}
                              </span>
                              {item.notes ? <span className="block truncate text-xs text-muted">{item.notes}</span> : null}
                            </span>
                            {item.toothFdi ? (
                              <Chip>
                                {t("tooth")} <span className="tabular">{item.toothFdi}</span>
                              </Chip>
                            ) : null}
                            <StatusBadge status={item.status} label={t(item.status)} />
                            {money ? (
                              <div className="flex basis-full flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                                {item.billedMinor === null ? (
                                  <>
                                    <p className="text-xs text-muted">
                                      {t("price")}{" "}
                                      <span className="tabular font-semibold text-foreground">{price(item.priceMinor ?? 0)}</span>
                                    </p>
                                    {/* Keyed apart from the payment sheet, so billing or un-billing never leaves one open as the other. */}
                                    <Sheet
                                      key="bill"
                                      title={t("addToBill")}
                                      description={`${patient.fullName} · ${name}`}
                                      triggerClassName={btn("soft", "sm")}
                                      trigger={
                                        <>
                                          <Receipt className="size-3.5" aria-hidden />
                                          {t("addToBill")}
                                        </>
                                      }
                                    >
                                      <ActionForm action={planBillAction} className="grid gap-4">
                                        <input type="hidden" name="patientId" value={patient.id} />
                                        <input type="hidden" name="itemId" value={item.id} />
                                        <input type="hidden" name="tab" value="clinical" />
                                        {item.isPackage ? (
                                          <p className="rounded-xl bg-sunken px-3 py-2 text-sm text-muted">
                                            {t("billPackageHint", { price: price(item.priceMinor ?? 0) })}
                                          </p>
                                        ) : (
                                          <Field label={t("amount")}>
                                            <input
                                              className={`${controlLargeClass} tabular`}
                                              name="amount"
                                              inputMode="decimal"
                                              dir="ltr"
                                              autoComplete="off"
                                              defaultValue={((item.priceMinor ?? 0) / 100).toFixed(2)}
                                              required
                                            />
                                          </Field>
                                        )}
                                        <p className="text-xs text-muted">{t("billHint")}</p>
                                        <SubmitButton
                                          label={t("addToBill")}
                                          pendingLabel={t("saving")}
                                          icon={<Receipt className="size-4" aria-hidden />}
                                        />
                                      </ActionForm>
                                    </Sheet>
                                  </>
                                ) : (
                                  <>
                                    {paidOf(
                                      {
                                        id: item.chargeId ?? "",
                                        amountMinor: item.billedMinor,
                                        listAmountMinor: item.listMinor,
                                        paidMinor: item.paidMinor,
                                      },
                                      true,
                                    )}
                                    {left > 0 ? (
                                      item.canUnbill ? (
                                        <ActionForm action={planUnbillAction} className="grid justify-items-end gap-2">
                                          <input type="hidden" name="patientId" value={patient.id} />
                                          <input type="hidden" name="itemId" value={item.id} />
                                          <input type="hidden" name="tab" value="clinical" />
                                          <SubmitButton
                                            label={t("removeFromBill")}
                                            pendingLabel={t("saving")}
                                            tone="danger"
                                            size="sm"
                                          />
                                        </ActionForm>
                                      ) : (
                                        <p className="tabular text-xs font-semibold text-danger">
                                          {t("remaining")} {price(left)}
                                        </p>
                                      )
                                    ) : (
                                      <StatusBadge status="done" label={t("paidInFull")} />
                                    )}
                                  </>
                                )}
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card
            title={t("soap")}
            icon={<NotebookPen aria-hidden />}
            action={
              editTeeth ? (
                <Sheet
                  title={t("newNote")}
                  description={patient.fullName}
                  triggerClassName={btn("soft", "sm")}
                  trigger={
                    <>
                      <Plus className="size-3.5" aria-hidden />
                      {t("newNote")}
                    </>
                  }
                >
                  <NoteForm patientId={patient.id} />
                </Sheet>
              ) : null
            }
          >
            {notes.length === 0 ? <p className="text-sm text-muted">{t("empty")}</p> : null}
            <ul className="grid items-start gap-3 lg:grid-cols-2">
              {notes.map((note) => (
                <li key={note.id} className="rounded-2xl border border-line p-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Avatar name={note.authorName} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{note.authorName}</p>
                      <p className="text-xs text-muted">{formatWhen(note.createdAt, zone, locale)}</p>
                    </div>
                    {note.source === "voice" ? (
                      <Chip icon={<Mic aria-hidden />}>{t("voiceNote")}</Chip>
                    ) : note.source !== "manual" ? (
                      <Chip>{note.source}</Chip>
                    ) : null}
                    {/* Notes written before the record became the dentist's keep their department. */}
                    {note.departmentKind === "dental" ? null : (
                      <DeptBadge kind={note.departmentKind} label={t(note.departmentKind)} />
                    )}
                  </div>
                  <p className="mt-3 text-sm whitespace-pre-wrap">{note.body}</p>
                </li>
              ))}
            </ul>
          </Card>
        </>
      ) : null}

      {tab === "photos" ? (
        <Card
          title={t("photos")}
          icon={<Camera aria-hidden />}
          action={
            desk || noteKinds.length > 0 ? (
              <Sheet
                title={t("upload")}
                description={patient.fullName}
                triggerClassName={btn("soft", "sm")}
                trigger={
                  <>
                    <Upload className="size-3.5" aria-hidden />
                    {t("upload")}
                  </>
                }
              >
                <ActionForm action={uploadPhotoAction} className="grid gap-4">
                  <input type="hidden" name="patientId" value={patient.id} />
                  <input type="hidden" name="tab" value="photos" />
                  <Field label={t("photos")}>
                    <input
                      className={`${controlClass} file:me-3 file:rounded-lg file:border-0 file:bg-gold-soft file:px-3 file:py-1 file:text-sm file:font-semibold file:text-gold`}
                      type="file"
                      name="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      required
                    />
                  </Field>
                  <Field label={t("kind")}>
                    <select className={controlClass} name="kind" defaultValue="clinical">
                      {desk ? <option value="id_document">{t("id_document")}</option> : null}
                      <option value="clinical">{t("clinical")}</option>
                      <option value="treatment_plan">{t("treatment_plan")}</option>
                      {desk ? <option value="other">{t("other")}</option> : null}
                    </select>
                  </Field>
                  <Field label={t("caption")}><input className={controlClass} name="caption" /></Field>
                  <SubmitButton label={t("upload")} pendingLabel={t("saving")} icon={<Upload className="size-4" aria-hidden />} />
                </ActionForm>
              </Sheet>
            ) : null
          }
        >
          {photos.length === 0 ? (
            <EmptyState icon={<Camera aria-hidden />} title={t("empty")} />
          ) : (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {photos.map((photo) => (
                <a
                  key={photo.id}
                  href={`/api/photos/${photo.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="group overflow-hidden rounded-2xl border border-line bg-sunken"
                >
                  <figure>
                    {/* Private files are served by an authenticated route. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/photos/${photo.id}`}
                      alt={photo.caption || t(photo.kind)}
                      loading="lazy"
                      className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    <figcaption className="bg-card px-3 py-2">
                      <span className="block text-xs font-semibold text-gold">{t(photo.kind)}</span>
                      <span className="block truncate text-sm text-muted">
                        {photo.caption || formatDate(photo.createdAt, zone, locale)}
                      </span>
                    </figcaption>
                  </figure>
                </a>
              ))}
            </div>
          )}
        </Card>
      ) : null}

      {tab === "finance" && balance ? (
        <Card
          title={t("payments")}
          icon={<Banknote aria-hidden />}
          action={<span className="tabular text-sm font-semibold text-ok">{price(balance.payments)}</span>}
        >
          {received.length === 0 ? (
            <EmptyState icon={<Wallet aria-hidden />} title={t("empty")} />
          ) : (
            <div className="-mx-5 overflow-x-auto px-5">
              <table className="w-full text-sm whitespace-nowrap">
                <thead>
                  <tr className="border-b border-line text-xs text-faint *:px-3 *:pb-2 *:font-semibold *:first:ps-0 *:last:pe-0">
                    <th scope="col" className="text-start">{t("date")}</th>
                    <th scope="col" className="text-start">{t("paymentTarget")}</th>
                    <th scope="col" className="text-start">{t("method")}</th>
                    <th scope="col" className="text-start">{t("branch")}</th>
                    <th scope="col" className="text-end">{t("amount")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {received.map((entry) => {
                    // The treatments this payment settled: the one it was taken for, or for an
                    // older payment recorded without one, the oldest debts it covered.
                    const paidFor = (settlement.paidFor.get(entry.id) ?? []).flatMap((id) =>
                      billed.filter((row) => row.id === id),
                    );
                    const names = [...new Set(paidFor.map((row) => row.note || t("charge")))];
                    const kinds = [...new Set(paidFor.flatMap((row) => (row.kind ? [row.kind] : [])))];
                    const Icon = METHODS.find(([method]) => method === entry.method)?.[1] ?? Banknote;
                    return (
                      <tr key={entry.id} className="*:px-3 *:py-3 *:first:ps-0 *:last:pe-0">
                        <td className="tabular">
                          {/* Each isolated, so the digits of the date and the time never run into each other. */}
                          <span className="inline-flex gap-2">
                            <bdi>{formatDate(entry.createdAt, zone, locale)}</bdi>
                            <bdi className="text-muted">{formatTime(entry.createdAt, zone)}</bdi>
                          </span>
                        </td>
                        <td>
                          <span className="flex items-center gap-2">
                            <span className="font-semibold">{names.join("، ") || "—"}</span>
                            {kinds.map((kind) => (
                              <DeptBadge key={kind} kind={kind} label={t(kind)} />
                            ))}
                          </span>
                          {entry.note && !names.includes(entry.note) ? (
                            <span className="block max-w-64 truncate text-xs text-muted" title={entry.note}>
                              {entry.note}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <span className="inline-flex items-center gap-1.5">
                            <Icon className="size-4 text-ok" aria-hidden />
                            {entry.method ? t(entry.method) : "—"}
                          </span>
                        </td>
                        <td className="text-muted">{entry.clinicName}</td>
                        <td className="tabular text-end font-semibold text-ok" dir="ltr">
                          {price(entry.amountMinor)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
    </>
  );
}

type Visit = Awaited<ReturnType<typeof listPatientVisits>>[number];

function VisitGroup({
  title,
  visits,
  zone,
  locale,
  label,
  extra,
  edit,
  wide = false,
}: {
  /** Heading over the list; left out when the card around it already says it. */
  title?: string;
  /** Two visits per row on a wide screen, for a list that has the full width of the page. */
  wide?: boolean;
  visits: Visit[];
  zone: string;
  locale: string;
  label: (key: Visit["status"] | Visit["departmentKind"]) => string;
  /** A second line under a visit, such as what is paid for it. */
  extra: (visit: Visit) => ReactNode;
  /** A button next to the status that opens the visit for changes. */
  edit: (visit: Visit) => ReactNode;
}): ReactNode {
  if (visits.length === 0) return null;
  const now = new Date();
  return (
    <div>
      {title ? <h3 className="mb-2 text-xs font-semibold tracking-wide text-faint uppercase">{title}</h3> : null}
      <ul className={`grid items-start gap-2 ${wide ? "lg:grid-cols-2" : ""}`}>
        {visits.map((visit) => (
          <li key={visit.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line p-3">
            <span
              aria-hidden
              className={`w-1 self-stretch rounded-full ${visit.departmentKind === "dental" ? "bg-dental" : "bg-aesthetic"}`}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{visit.serviceName || label(visit.departmentKind)}</p>
              <p className="truncate text-xs text-muted">
                {formatWhen(visit.startsAt, zone, locale)} · {visit.clinicianName} · {visit.clinicName}
              </p>
            </div>
            {/* A visit that is simply booked and still to come needs no badge; anything else says what happened. */}
            {visit.status === "confirmed" && visit.startsAt > now ? null : (
              <StatusBadge status={visit.status} label={label(visit.status)} />
            )}
            {edit(visit)}
            {extra(visit)}
          </li>
        ))}
      </ul>
    </div>
  );
}
