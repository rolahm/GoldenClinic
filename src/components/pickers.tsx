"use client";

import { useEffect, useId, useMemo, useOptimistic, useRef, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { controlClass } from "@/components/styles";

const shell =
  "flex items-center gap-2 border border-line bg-card text-muted transition focus-within:border-gold-bright focus-within:ring-4 focus-within:ring-gold-bright/20 [&>svg]:size-4 [&>svg]:shrink-0";
const select = "min-w-0 flex-1 cursor-pointer bg-transparent font-semibold text-foreground outline-none";

/** Dropdown whose options are pages: choosing one goes there. */
export function LinkSelect({
  label,
  icon,
  value,
  options,
}: {
  label: string;
  icon: ReactNode;
  /** `href` of the option for the page being shown. */
  value: string;
  options: { href: string; label: string }[];
}) {
  const router = useRouter();
  return (
    <label className={`${shell} min-h-10 rounded-xl px-3 text-sm shadow-soft`}>
      {icon}
      <span className="sr-only">{label}</span>
      <select className={select} value={value} onChange={(event) => router.push(event.target.value)}>
        {options.map((option) => (
          <option key={option.href} value={option.href}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Small dropdown that saves as soon as a choice is made. The choice shows while
 * the action runs, then the saved value takes over, so a refused change snaps back.
 */
export function AutoSubmitSelect({
  action,
  fields,
  name,
  label,
  icon,
  value,
  options,
}: {
  action: (formData: FormData) => Promise<void>;
  /** Hidden values sent along with the choice. */
  fields: Record<string, string>;
  name: string;
  label: string;
  icon: ReactNode;
  /** The saved value. */
  value: string;
  options: { value: string; label: string }[];
}) {
  const [shown, setShown] = useOptimistic(value);
  return (
    <form
      action={async (formData) => {
        setShown(String(formData.get(name) ?? ""));
        await action(formData);
      }}
    >
      {Object.entries(fields).map(([key, field]) => (
        <input key={key} type="hidden" name={key} value={field} />
      ))}
      <label className={`${shell} min-h-8 rounded-lg px-2 text-xs`}>
        {icon}
        <span className="sr-only">{label}</span>
        <select
          className={select}
          name={name}
          value={shown}
          onChange={(event) => event.target.form?.requestSubmit()}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </form>
  );
}

/** Lowercases and folds Arabic spelling variants, so a search matches however the name was typed. */
function fold(text: string) {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

/** How many matches the list shows at once; typing more narrows it down. */
const SHOWN = 50;

/**
 * Patient field that is searched by typing a name or a phone number, then
 * picked from the matches. The chosen patient's id is submitted under `name`.
 */
export function PatientPicker({
  label,
  name,
  patients,
  value,
  onChange,
  className = "",
}: {
  label: string;
  name: string;
  patients: { id: string; fullName: string; phone: string }[];
  /** Id of the chosen patient, or empty while none is chosen. */
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  const t = useTranslations("common");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(() => patients.find((patient) => patient.id === value)?.fullName ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    const text = fold(query);
    const digits = query.replace(/\D/g, "");
    // With a patient chosen the box holds their name, and the list offers everyone again.
    const found =
      !text || value
        ? patients
        : patients.filter(
            (patient) =>
              fold(patient.fullName).includes(text) ||
              (digits.length > 0 && patient.phone.replace(/\D/g, "").includes(digits)),
          );
    return found.slice(0, SHOWN);
  }, [patients, query, value]);

  useEffect(() => {
    // Typed text alone is not a choice: the form waits for a pick from the list.
    input.current?.setCustomValidity(value ? "" : t("pickPatient"));
  }, [value, t]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  const pick = (patient: { id: string; fullName: string }) => {
    onChange(patient.id);
    setQuery(patient.fullName);
    setOpen(false);
  };

  return (
    <div className={`grid content-start gap-1.5 text-sm ${className}`}>
      <label htmlFor={id} className="font-medium text-muted">
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
        <input
          ref={input}
          id={id}
          className={`${controlClass} ps-9`}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined}
          autoComplete="off"
          placeholder={t("searchPatient")}
          required
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(0);
            if (value) onChange("");
          }}
          onFocus={(event) => {
            setOpen(true);
            event.target.select();
          }}
          // Also on click: the box may already hold the focus with the list closed.
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              const step = event.key === "ArrowDown" ? 1 : -1;
              setActive((current) => Math.min(Math.max(current + step, 0), Math.max(matches.length - 1, 0)));
            } else if (event.key === "Enter" && open && matches[active]) {
              event.preventDefault();
              pick(matches[active]);
            } else if (event.key === "Escape" && open) {
              // Closes the list only, not the sheet the form sits in.
              event.preventDefault();
              setOpen(false);
            }
          }}
        />
        <input type="hidden" name={name} value={value} />
        {open ? (
          <ul
            id={`${id}-list`}
            role="listbox"
            aria-label={label}
            className="absolute inset-x-0 top-full z-10 mt-1 max-h-56 overflow-y-auto rounded-xl border border-line bg-card p-1 shadow-lift"
          >
            {matches.length === 0 ? <li className="px-3 py-2 text-muted">{t("noMatch")}</li> : null}
            {matches.map((patient, index) => (
              <li
                key={patient.id}
                id={`${id}-${index}`}
                role="option"
                aria-selected={patient.id === value}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 ${
                  index === active ? "bg-gold-soft text-gold" : ""
                }`}
                // Keeps the focus in the box, so the list is still there for the click.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(patient)}
              >
                <span className="truncate font-medium">{patient.fullName}</span>
                <span dir="ltr" className="tabular shrink-0 text-xs text-muted">
                  {patient.phone}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
