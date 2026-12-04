"use client";

import { useState } from "react";
import { ListPlus, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { FDI_LOWER, FDI_UPPER, PLAN_EVENT, TOOTH_STATUSES, type ToothStatus } from "@/lib/teeth";
import { teethAction } from "@/server/actions";
import { btn } from "@/components/styles";
import { ActionForm, SubmitButton } from "@/components/ui";
import { VoiceField } from "@/components/voice-field";

type Tooth = { status: ToothStatus; note: string };
type Chart = Record<number, Tooth>;

const tones: Record<ToothStatus, { fill: string; stroke: string }> = {
  sound: { fill: "#fffdf8", stroke: "#cbbda6" },
  caries: { fill: "#f4c4b9", stroke: "#b0443a" },
  filling: { fill: "#cde2f2", stroke: "#3a78ad" },
  crown: { fill: "#f0d99c", stroke: "#a87a2c" },
  missing: { fill: "transparent", stroke: "#cbbda6" },
  implant: { fill: "#dcd5f2", stroke: "#6a58b0" },
  root_canal: { fill: "#f7d9b3", stroke: "#c2772a" },
  extraction_planned: { fill: "#fbe9e6", stroke: "#b0443a" },
};

// Crown at the bottom, roots on top; lower teeth are drawn mirrored.
const MOLAR =
  "M5 22C3 14 5 4 9 3C12 2.5 14 9 16 13C18 9 20 2.5 23 3C27 4 29 14 27 22C30 27 30 37 26 41C23 43.5 19 42 16 41C13 42 9 43.5 6 41C2 37 2 27 5 22Z";
const SINGLE =
  "M9 22C8 14 11 4 16 3C21 4 24 14 23 22C27 27 27 37 23 41C20 43.5 12 43.5 9 41C5 37 5 27 9 22Z";

function shape(fdi: number) {
  const position = fdi % 10;
  // Phone widths keep all sixteen teeth of a jaw on a 390px screen without scrolling.
  if (position >= 6) return { path: MOLAR, width: "w-[21px] sm:w-[34px]" };
  if (position >= 4) return { path: SINGLE, width: "w-[19px] sm:w-[29px]" };
  return { path: SINGLE, width: "w-[17px] sm:w-[25px]" };
}

function ToothIcon({ fdi, status, lower }: { fdi: number; status: ToothStatus; lower: boolean }) {
  const { path, width } = shape(fdi);
  const tone = tones[status];
  // An implant is a single post, whatever tooth it replaces.
  const twoRoots = path === MOLAR && status !== "implant";
  return (
    <svg viewBox="0 0 32 44" aria-hidden className={`${width} h-auto ${lower ? "-scale-y-100" : ""}`}>
      <path
        d={twoRoots ? MOLAR : SINGLE}
        fill={tone.fill}
        stroke={tone.stroke}
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeDasharray={status === "missing" ? "3 3" : undefined}
      />
      {status === "root_canal" ? (
        <path
          d={twoRoots ? "M9.5 8v15M22.5 8v15" : "M16 7v19"}
          stroke={tone.stroke}
          strokeWidth={2}
          strokeLinecap="round"
        />
      ) : null}
      {status === "implant" ? (
        <path d="M13 7h6M12.5 12h7M13 17h6" stroke={tone.stroke} strokeWidth={1.8} strokeLinecap="round" />
      ) : null}
      {status === "extraction_planned" ? (
        <path d="M8 10l16 26M24 10 8 36" stroke={tone.stroke} strokeWidth={2} strokeLinecap="round" />
      ) : null}
    </svg>
  );
}

export function Odontogram({
  patientId,
  initial,
  editable,
  planned = [],
}: {
  patientId: string;
  initial: Chart;
  editable: boolean;
  /** Treatment-plan lines that name a tooth, so the chart can show where work is planned. */
  planned?: { toothFdi: number; name: string; done: boolean }[];
}) {
  const t = useTranslations("common");
  const [teeth, setTeeth] = useState<Chart>(initial);
  const [selected, setSelected] = useState<number | null>(null);
  const read = (fdi: number): Tooth => teeth[fdi] ?? { status: "sound", note: "" };
  const saved = (fdi: number): Tooth => initial[fdi] ?? { status: "sound", note: "" };
  const all = [...FDI_UPPER, ...FDI_LOWER];
  const dirty = all.some((fdi) => read(fdi).status !== saved(fdi).status || read(fdi).note !== saved(fdi).note);
  const current = selected ? read(selected) : null;
  const linesOf = (fdi: number) => planned.filter((line) => line.toothFdi === fdi);
  const open = (fdi: number) => linesOf(fdi).some((line) => !line.done);
  const update = (patch: Partial<Tooth>) => {
    if (!selected) return;
    setTeeth((chart) => ({ ...chart, [selected]: { ...read(selected), ...patch } }));
  };

  const row = (numbers: number[], lower: boolean) => (
    <div className="flex items-end justify-center">
      {numbers.map((fdi, index) => {
        const tooth = read(fdi);
        const active = fdi === selected;
        const inPlan = open(fdi);
        const about = `${fdi} · ${t(tooth.status)}${inPlan ? ` · ${t("inPlan")}` : ""}`;
        return (
          <div key={fdi} className={`flex ${index === 8 ? "ms-1 border-s border-dashed border-line ps-1 sm:ms-2 sm:ps-2" : ""}`}>
            <button
              type="button"
              aria-pressed={active}
              aria-label={about}
              title={`${about}${tooth.note ? ` · ${tooth.note}` : ""}`}
              onClick={() => setSelected(active ? null : fdi)}
              className={`flex items-center gap-1 rounded-lg py-1.5 transition sm:rounded-xl sm:px-1 ${lower ? "flex-col-reverse" : "flex-col"} ${
                active ? "bg-gold-soft ring-2 ring-gold-bright" : "hover:bg-sunken"
              }`}
            >
              <ToothIcon fdi={fdi} status={tooth.status} lower={lower} />
              <span className={`tabular text-[10px] font-semibold sm:text-xs ${active ? "text-gold" : "text-muted"}`}>
                {fdi}
              </span>
              {/* Work still planned for this tooth. The place is kept on every tooth so the rows stay level. */}
              <span aria-hidden className={`size-1.5 rounded-full ${inPlan ? "bg-gold-bright" : "bg-transparent"}`} />
            </button>
          </div>
        );
      })}
    </div>
  );

  const chart = (
    <div className="grid gap-4">
      <div className="overflow-x-auto pb-1">
        {/* The chart keeps the clinical orientation in every language. */}
        <div dir="ltr" className="mx-auto grid w-max gap-1">
          <p className="text-center text-xs font-medium text-faint">{t("upperJaw")}</p>
          {row(FDI_UPPER, false)}
          <div className="my-1 border-t border-dashed border-line" />
          {row(FDI_LOWER, true)}
          <p className="text-center text-xs font-medium text-faint">{t("lowerJaw")}</p>
        </div>
      </div>

      <div className="rounded-2xl bg-sunken p-4">
        {selected && current ? (
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="tabular grid size-10 place-items-center rounded-xl bg-card text-base font-semibold shadow-soft">
              {selected}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t(current.status)}</p>
              {!editable && current.note ? <p className="text-sm text-muted">{current.note}</p> : null}
              {linesOf(selected).length > 0 ? (
                <p className="text-sm text-muted">
                  {t("inPlan")}:{" "}
                  {linesOf(selected).map((line, index) => (
                    <span key={index} className={line.done ? "line-through" : "font-medium text-foreground"}>
                      {index > 0 ? "، " : ""}
                      {line.name}
                    </span>
                  ))}
                </p>
              ) : null}
            </div>
            {editable ? (
              <button
                type="button"
                className={btn("soft", "sm")}
                aria-haspopup="dialog"
                onClick={() => window.dispatchEvent(new CustomEvent(PLAN_EVENT, { detail: String(selected) }))}
              >
                <ListPlus className="size-3.5" aria-hidden />
                {t("addToPlan")}
              </button>
            ) : null}
          </div>
        ) : editable ? (
          <p className="mb-3 text-sm text-muted">{t("selectTooth")}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {TOOTH_STATUSES.map((status) => {
            const count = all.filter((fdi) => read(fdi).status === status).length;
            const active = current?.status === status;
            const tone = tones[status];
            const content = (
              <>
                <span
                  aria-hidden
                  className="size-3 rounded-full border-2"
                  style={{ background: tone.fill, borderColor: tone.stroke }}
                />
                {t(status)}
                {status !== "sound" && count > 0 ? <span className="tabular text-faint">{count}</span> : null}
              </>
            );
            const pill = `inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
              active ? "border-gold-bright bg-card text-foreground shadow-soft" : "border-transparent bg-card/60 text-muted"
            }`;
            return editable ? (
              <button
                key={status}
                type="button"
                disabled={!selected}
                aria-pressed={active}
                onClick={() => update({ status })}
                className={`${pill} enabled:hover:border-line enabled:hover:text-foreground disabled:cursor-default`}
              >
                {content}
              </button>
            ) : (
              <span key={status} className={pill}>
                {content}
              </span>
            );
          })}
        </div>
        {planned.some((line) => !line.done) ? (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-muted">
            <span aria-hidden className="size-1.5 rounded-full bg-gold-bright" />
            {t("inPlan")}
          </p>
        ) : null}
        {editable && selected && current ? (
          <div className="mt-3">
            <VoiceField
              value={current.note}
              onChange={(note) => update({ note })}
              placeholder={t("notes")}
              label={`${t("notes")} ${selected}`}
            />
          </div>
        ) : null}
      </div>
    </div>
  );

  if (!editable) return chart;

  return (
    <ActionForm action={teethAction} className="grid gap-4">
      <input type="hidden" name="patientId" value={patientId} />
      <input type="hidden" name="tab" value="clinical" />
      {all.map((fdi) => (
        <span key={fdi} hidden>
          <input type="hidden" name={`tooth-${fdi}`} value={read(fdi).status} />
          <input type="hidden" name={`note-${fdi}`} value={read(fdi).note} />
        </span>
      ))}
      {chart}
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton label={t("save")} pendingLabel={t("saving")} icon={<Save className="size-4" aria-hidden />} />
        {dirty ? <p className="text-sm font-medium text-gold">{t("unsaved")}</p> : null}
      </div>
    </ActionForm>
  );
}
