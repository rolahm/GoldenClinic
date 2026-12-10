import { Building2, DoorOpen, Image as ImageIcon, Mail, MapPin, Pencil, Plus, TrendingUp, UserPlus, Users, Wallet, X } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { getActor } from "@/lib/auth";
import { nextStaffColor, STAFF_COLORS, staffColorKey } from "@/lib/colors";
import { canManageStaff, departmentsTreated, jobOf } from "@/lib/permissions";
import { Avatar, Card, Chip, DeptBadge, Forbidden, PageHeader } from "@/components/bits";
import { BrandMark } from "@/components/brand";
import { Sheet } from "@/components/sheet";
import { StaffForm } from "@/components/staff-form";
import { btn, controlClass, iconButtonClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { orgLogoAction, removeRoomAction, renameClinicAction, roomAction } from "@/server/actions";
import { listRooms } from "@/server/rooms";
import { listStaff } from "@/server/staff";

export const instant = false;

const jobTones = {
  owner: "bg-gold-soft text-gold",
  secretary: "bg-info-soft text-info",
  dentist: "bg-dental-soft text-dental",
  aesthetician: "bg-aesthetic-soft text-aesthetic",
  lab_coordinator: "bg-ok-soft text-ok",
};

export default async function StaffPage() {
  const actor = await getActor();
  const t = await getTranslations("common");
  if (!canManageStaff(actor)) return <Forbidden message={t("forbidden")} />;
  const [people, rooms] = await Promise.all([listStaff(actor), listRooms(actor)]);
  const clinics = actor.clinics;
  const freeColor = nextStaffColor(people.map((person) => person.color));

  return (
    <>
      <PageHeader title={t("staff")}>
        <Sheet
          title={t("newStaff")}
          triggerClassName={btn("primary")}
          trigger={
            <>
              <UserPlus className="size-4" aria-hidden />
              {t("newStaff")}
            </>
          }
        >
          <StaffForm clinics={clinics} freeColor={freeColor} />
        </Sheet>
      </PageHeader>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title={t("staff")} icon={<Users aria-hidden />}>
          <ul className="divide-y divide-line">
            {people.map((person) => {
              const { job, works } = jobOf(person.role, person.departmentKind);
              const treats = departmentsTreated(person.departmentKind, person.treatsBoth ?? false);
              // Only people who treat have a calendar color.
              const color = person.departmentKind ? staffColorKey(person.color, person.membershipId) : null;
              const everywhere = person.role === "owner" && person.clinicIds.length === 0;
              const branches = everywhere
                ? [t("allBranches")]
                : person.clinicIds.map((id) => clinics.find((clinic) => clinic.id === id)?.name ?? id);
              const money = person.role === "owner" || person.seesMoney;
              const revenue = person.role === "owner" || person.seesRevenue;
              return (
                <li key={person.membershipId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0">
                  <Avatar name={person.name} />
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="flex items-center gap-2 font-semibold">
                      <span className="truncate">
                        {person.displayTitle ? <span className="font-normal text-muted">{person.displayTitle} </span> : null}
                        {person.name}
                      </span>
                      {color ? (
                        <span
                          className="size-3 shrink-0 rounded-full"
                          style={{ backgroundColor: STAFF_COLORS[color].solid }}
                          title={t("color")}
                          aria-hidden
                        />
                      ) : null}
                    </p>
                    <p className="flex items-center gap-1.5 truncate text-sm text-muted">
                      <Mail className="size-3.5 shrink-0" aria-hidden />
                      <span dir="ltr" className="truncate">{person.email}</span>
                    </p>
                    <p className="mt-1.5 flex flex-wrap gap-1.5">
                      {branches.map((name) => (
                        <Chip key={name} icon={<MapPin aria-hidden />}>
                          {name}
                        </Chip>
                      ))}
                      {money ? <Chip icon={<Wallet aria-hidden />}>{t("permMoney")}</Chip> : null}
                      {revenue ? <Chip icon={<TrendingUp aria-hidden />}>{t("permRevenue")}</Chip> : null}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {treats.map((kind) => (
                      <DeptBadge key={kind} kind={kind} label={t(kind)} />
                    ))}
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${jobTones[job]}`}>
                      {works ? `${t(job)} · ${t(works)}` : t(job)}
                    </span>
                    <Sheet
                      title={t("editStaff")}
                      triggerClassName={iconButtonClass}
                      triggerLabel={t("editStaff")}
                      trigger={<Pencil className="size-4" aria-hidden />}
                    >
                      <StaffForm
                        clinics={clinics}
                        freeColor={freeColor}
                        person={{
                          membershipId: person.membershipId,
                          name: person.name,
                          email: person.email,
                          job,
                          worksAs: works === "dentist" || works === "aesthetician" ? works : "",
                          treatsBoth: person.treatsBoth ?? false,
                          displayTitle: person.displayTitle ?? "",
                          color: color ?? freeColor,
                          seesMoney: person.seesMoney,
                          seesRevenue: person.seesRevenue,
                          clinicIds: person.clinicIds,
                        }}
                      />
                    </Sheet>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        {actor.role === "owner" ? (
          <Card title={t("orgLogo")} icon={<ImageIcon aria-hidden />}>
            <div className="flex flex-wrap items-center gap-4">
              {actor.organizationLogoUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element -- small owner-uploaded file */
                <img
                  src={actor.organizationLogoUrl}
                  alt={actor.organizationName}
                  className="h-14 w-auto max-w-48 rounded-xl bg-ink object-contain"
                />
              ) : (
                <BrandMark />
              )}
              <ActionForm action={orgLogoAction} className="flex flex-1 flex-wrap items-end gap-2">
                <Field label={t("orgLogo")} className="min-w-56 flex-1">
                  <input
                    className={controlClass}
                    type="file"
                    name="file"
                    accept="image/png,image/jpeg,image/webp"
                    required
                  />
                </Field>
                <SubmitButton label={t("save")} pendingLabel={t("saving")} tone="ghost" />
              </ActionForm>
              {actor.organizationLogoUrl ? (
                <ActionForm action={orgLogoAction}>
                  <input type="hidden" name="remove" value="1" />
                  <SubmitButton label={t("removeLogo")} pendingLabel={t("saving")} tone="danger" size="sm" />
                </ActionForm>
              ) : null}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-faint">{t("logoHint")}</p>
          </Card>
        ) : null}

        <Card title={t("branches")} icon={<Building2 aria-hidden />}>
          <div className="grid gap-6 divide-y divide-line [&>*:not(:first-child)]:pt-6">
            {clinics.map((clinic) => {
              const here = rooms.filter((room) => room.clinicId === clinic.id);
              return (
                <section key={clinic.id} className="grid gap-4">
                  <ActionForm action={renameClinicAction} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
                    <input type="hidden" name="clinicId" value={clinic.id} />
                    <Field label={t("renameBranch")}>
                      <input className={controlClass} name="name" defaultValue={clinic.name} required />
                    </Field>
                    <SubmitButton label={t("save")} pendingLabel={t("saving")} tone="ghost" />
                  </ActionForm>

                  <div>
                    <h3 className="mb-2 flex items-center gap-1.5 text-sm font-medium text-muted">
                      <DoorOpen className="size-4" aria-hidden />
                      {t("rooms")}
                    </h3>
                    {here.length === 0 ? (
                      <p className="text-sm text-faint">{t("noRooms")}</p>
                    ) : (
                      <ul className="flex flex-wrap gap-2">
                        {here.map((room) => (
                          <li
                            key={room.id}
                            className="flex items-center gap-2 rounded-xl border border-line bg-card py-1 ps-3 pe-1 text-sm font-medium"
                          >
                            {room.name}
                            <DeptBadge kind={room.departmentKind} label={t(room.departmentKind)} />
                            <form action={removeRoomAction}>
                              <input type="hidden" name="roomId" value={room.id} />
                              <button
                                className="grid size-7 place-items-center rounded-lg text-faint transition hover:bg-danger-soft hover:text-danger"
                                aria-label={`${t("removeRoom")}: ${room.name}`}
                                title={t("removeRoom")}
                              >
                                <X className="size-4" aria-hidden />
                              </button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <ActionForm action={roomAction} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
                    <input type="hidden" name="clinicId" value={clinic.id} />
                    <Field label={t("addRoom")}>
                      <input className={controlClass} name="name" placeholder={t("roomName")} required autoComplete="off" />
                    </Field>
                    <select className={`${controlClass} w-auto`} name="departmentKind" aria-label={t("department")} defaultValue="dental">
                      <option value="dental">{t("dental")}</option>
                      <option value="aesthetic">{t("aesthetic")}</option>
                    </select>
                    <SubmitButton
                      label={t("add")}
                      pendingLabel={t("saving")}
                      tone="soft"
                      icon={<Plus className="size-4" aria-hidden />}
                    />
                  </ActionForm>
                </section>
              );
            })}
          </div>
        </Card>
      </div>
    </>
  );
}
