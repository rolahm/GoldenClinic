"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { bookAction } from "@/server/actions";
import { PatientPicker } from "@/components/pickers";
import { controlClass } from "@/components/styles";
import { ActionForm, Field, SubmitButton } from "@/components/ui";
import { VoiceField } from "@/components/voice-field";
import { BOOK_EVENT, freeSlots, type Busy, type CalendarView } from "@/lib/calendar";
import type { DepartmentKind } from "@/lib/permissions";

type Patient = { id: string; fullName: string; phone: string };
type Clinician = { membershipId: string; name: string; title: string; treats: DepartmentKind[] };
type Room = { id: string; name: string; departmentKind: DepartmentKind };
type Service = {
  id: string;
  name: string;
  departmentKind: DepartmentKind;
  durationMinutes: number;
  priceMinor: number;
};
type Pack = {
  id: string;
  patientId: string;
  name: string;
  departmentKind: DepartmentKind;
  remaining: number;
  total: number;
  durationMinutes: number;
};

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; tone?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="grid content-start gap-1.5 text-sm">
      <span className="font-medium text-muted">{label}</span>
      <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-sunken p-1">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option.value)}
              className={`min-h-8 rounded-lg px-3 text-sm font-semibold transition ${
                active ? `bg-card shadow-soft ${option.tone ?? "text-foreground"}` : "text-muted hover:text-foreground"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Opens the booking sheet with the date already set to `day` (`YYYY-MM-DD`). */
export function BookDayButton({
  day,
  label,
  className,
  children,
}: {
  day: string;
  label: string;
  className: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      aria-haspopup="dialog"
      onClick={() => window.dispatchEvent(new CustomEvent(BOOK_EVENT, { detail: day }))}
    >
      {children}
    </button>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-sunken px-3 py-2 text-sm text-muted">{children}</p>;
}

export function AppointmentForm({
  patients,
  clinicians,
  rooms,
  services,
  packs,
  defaultPatientId,
  defaultDay,
  returnView,
  ownFile = false,
}: {
  patients: Patient[];
  clinicians: Clinician[];
  /** Rooms of the branch being booked; picking one is optional. */
  rooms: Room[];
  services: Service[];
  packs: Pack[];
  defaultPatientId: string;
  /** The day the calendar is showing (`YYYY-MM-DD`). */
  defaultDay: string;
  /** Calendar view to land on after booking. */
  returnView: CalendarView;
  /** Booking from inside a patient's file: the patient is settled, and booking returns to the file. */
  ownFile?: boolean;
}) {
  const t = useTranslations("common");
  const [patientId, setPatientId] = useState(defaultPatientId);
  const [kind, setKind] = useState<DepartmentKind>("dental");
  const [mode, setMode] = useState<"service" | "package">("service");
  const [clinicianChoice, setClinicianChoice] = useState("");
  const [serviceChoice, setServiceChoice] = useState("");
  const [packChoice, setPackChoice] = useState("");
  const [roomChoice, setRoomChoice] = useState("");
  const [day, setDay] = useState(defaultDay);
  const [time, setTime] = useState("");
  // Bumped each time the sheet is opened, so the free times are read afresh.
  const [opened, setOpened] = useState(0);
  const [taken, setTaken] = useState<{ day: string; busy: Busy[] | null; notBefore: number } | null>(null);

  useEffect(() => {
    // Clicking a day books that day; the main button books the day on screen.
    const pick = (event: Event) => {
      setDay((event as CustomEvent<string | null>).detail || defaultDay);
      setTime("");
      setOpened((count) => count + 1);
    };
    window.addEventListener(BOOK_EVENT, pick);
    return () => window.removeEventListener(BOOK_EVENT, pick);
  }, [defaultDay]);

  useEffect(() => {
    let stale = false;
    fetch(`/api/busy?day=${day}`)
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((data: { busy: Busy[]; notBefore: number } | null) => {
        if (!stale) setTaken({ day, busy: data?.busy ?? null, notBefore: data?.notBefore ?? 0 });
      });
    return () => {
      stale = true;
    };
  }, [day, opened]);
  const doctors = useMemo(
    () => clinicians.filter((item) => item.treats.includes(kind)),
    [clinicians, kind],
  );
  const places = useMemo(() => rooms.filter((item) => item.departmentKind === kind), [rooms, kind]);
  const offered = useMemo(
    () => services.filter((item) => item.departmentKind === kind),
    [services, kind],
  );
  const owned = useMemo(
    () => packs.filter((item) => item.patientId === patientId && item.departmentKind === kind && item.remaining > 0),
    [packs, patientId, kind],
  );

  // A choice only holds while it is still on offer; otherwise the first option stands in.
  const held = (choice: string, ids: string[], fallback = ids[0] ?? "") => (ids.includes(choice) ? choice : fallback);
  const clinicianId = held(clinicianChoice, doctors.map((item) => item.membershipId));
  const serviceId = held(serviceChoice, offered.map((item) => item.id));
  const packId = held(packChoice, owned.map((item) => item.id));
  const roomId = held(roomChoice, places.map((item) => item.id), "");
  const minutes =
    mode === "service"
      ? (offered.find((item) => item.id === serviceId)?.durationMinutes ?? 0)
      : (owned.find((item) => item.id === packId)?.durationMinutes ?? 0);

  const loading = taken?.day !== day;
  const slots = useMemo(
    () =>
      taken?.day === day && taken.busy && clinicianId && minutes > 0
        ? freeSlots(taken.busy, { clinicianMembershipId: clinicianId, roomId }, minutes, taken.notBefore)
        : [],
    [taken, day, clinicianId, roomId, minutes],
  );
  // The picked time stays while it is still free; otherwise the earliest free time is offered.
  const start = slots.includes(time) ? time : (slots[0] ?? "");

  return (
    <ActionForm action={bookAction} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="departmentKind" value={kind} />
      <input type="hidden" name="view" value={returnView} />
      {ownFile ? (
        <>
          <input type="hidden" name="patientId" value={patientId} />
          <input type="hidden" name="returnTo" value="patient" />
        </>
      ) : (
        <PatientPicker
          label={t("patients")}
          name="patientId"
          patients={patients}
          value={patientId}
          onChange={setPatientId}
          className="sm:col-span-2"
        />
      )}
      <Choice
        label={t("department")}
        value={kind}
        onChange={setKind}
        options={[
          { value: "dental", label: t("dental"), tone: "text-dental" },
          { value: "aesthetic", label: t("aesthetic"), tone: "text-aesthetic" },
        ]}
      />
      <Choice
        label={t("kind")}
        value={mode}
        onChange={setMode}
        options={[
          { value: "service", label: t("singleVisit") },
          { value: "package", label: t("packageSession") },
        ]}
      />
      <Field label={t("clinician")}>
        <select
          className={controlClass}
          name="clinicianMembershipId"
          value={clinicianId}
          onChange={(event) => setClinicianChoice(event.target.value)}
          required
        >
          {doctors.map((doctor) => (
            <option key={doctor.membershipId} value={doctor.membershipId}>
              {doctor.title ? `${doctor.title} ${doctor.name}` : doctor.name}
            </option>
          ))}
        </select>
      </Field>
      {mode === "service" ? (
        <Field label={t("service")}>
          <select
            className={controlClass}
            name="serviceId"
            value={serviceId}
            onChange={(event) => setServiceChoice(event.target.value)}
            required
          >
            {offered.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name} · {t("minutes", { count: service.durationMinutes })}
              </option>
            ))}
          </select>
          <input type="hidden" name="patientPackageId" value="" />
        </Field>
      ) : (
        <Field label={t("packages")}>
          {owned.length > 0 ? (
            <select
              className={controlClass}
              name="patientPackageId"
              value={packId}
              onChange={(event) => setPackChoice(event.target.value)}
              required
            >
              {owned.map((pack) => (
                <option key={pack.id} value={pack.id}>
                  {pack.name} · {t("sessionProgress", { used: pack.total - pack.remaining, total: pack.total })}
                </option>
              ))}
            </select>
          ) : (
            <>
              <Hint>{t("empty")}</Hint>
              <input type="hidden" name="patientPackageId" value="" />
            </>
          )}
          <input type="hidden" name="serviceId" value="" />
        </Field>
      )}
      <Field label={t("date")}>
        <input
          className={controlClass}
          type="date"
          required
          value={day}
          onChange={(event) => {
            if (event.target.value) setDay(event.target.value);
          }}
        />
      </Field>
      {places.length > 0 ? (
        <Field label={t("room")}>
          <select
            className={controlClass}
            name="roomId"
            value={roomId}
            onChange={(event) => setRoomChoice(event.target.value)}
          >
            <option value="">{t("noRoom")}</option>
            {places.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <fieldset className="grid gap-1.5 text-sm sm:col-span-2">
        <legend className="mb-1.5 font-medium text-muted">{t("freeTimes")}</legend>
        <input type="hidden" name="startsAt" value={start ? `${day}T${start}` : ""} />
        {loading ? (
          <Hint>{t("loadingTimes")}</Hint>
        ) : slots.length === 0 ? (
          <Hint>{t("noFreeTimes")}</Hint>
        ) : (
          <div
            role="radiogroup"
            aria-label={t("freeTimes")}
            className="grid max-h-44 grid-cols-4 gap-1.5 overflow-y-auto rounded-xl border border-line p-1.5 sm:grid-cols-6"
          >
            {slots.map((slot) => (
              <button
                key={slot}
                type="button"
                role="radio"
                aria-checked={slot === start}
                onClick={() => setTime(slot)}
                className={`tabular min-h-9 rounded-lg text-sm font-semibold transition ${
                  slot === start
                    ? "bg-linear-to-b from-[#dbb76c] to-[#c49a45] text-ink shadow-soft"
                    : "bg-sunken text-foreground hover:bg-gold-soft hover:text-gold"
                }`}
              >
                {slot}
              </button>
            ))}
          </div>
        )}
      </fieldset>
      <Field label={t("notes")} className="sm:col-span-2">
        <VoiceField name="notes" />
      </Field>
      <div className="sm:col-span-2">
        <SubmitButton
          label={t("book")}
          pendingLabel={t("saving")}
          icon={<CalendarPlus className="size-4" aria-hidden />}
          className="w-full sm:w-auto"
        />
      </div>
    </ActionForm>
  );
}
