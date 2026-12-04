import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { DepartmentKind } from "@/lib/permissions";

export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

export function Card({
  title,
  icon,
  action,
  children,
  className = "",
  tone = "gold",
}: {
  title?: string;
  icon?: ReactNode;
  /** Colour of the icon tile; a department's card takes the department's colour. */
  tone?: "gold" | DepartmentKind;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-3xl border border-line bg-card p-5 shadow-soft ${className}`}>
      {title ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2.5 text-base font-semibold">
            {icon ? (
              <span className={`grid size-8 place-items-center rounded-xl [&>svg]:size-4 ${statTones[tone]}`}>
                {icon}
              </span>
            ) : null}
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const avatarTones = [
  "bg-gold-soft text-gold",
  "bg-dental-soft text-dental",
  "bg-aesthetic-soft text-aesthetic",
  "bg-info-soft text-info",
  "bg-ok-soft text-ok",
];

function initials(name: string) {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((word) => word && !word.endsWith("."));
  const first = words[0] ?? name.trim();
  const head = [...first][0] ?? "";
  // Joined Arabic or Hebrew initials read as a word, so one letter is enough.
  if (!/[a-z]/i.test(head)) return head;
  const tail = [...(words[1] ?? "")][0] ?? "";
  return (head + tail).toUpperCase();
}

export function Avatar({
  name,
  size = "md",
  className = "",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973;
  const box = size === "lg" ? "size-16 text-2xl" : size === "sm" ? "size-8 text-sm" : "size-11 text-base";
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-semibold ${box} ${avatarTones[hash % avatarTones.length]} ${className}`}
    >
      {initials(name)}
    </span>
  );
}

const statusTones: Record<string, string> = {
  confirmed: "bg-gold-soft text-gold",
  postponed: "bg-info-soft text-info",
  arrived: "bg-ok-soft text-ok",
  no_show: "bg-danger-soft text-danger",
  cancelled: "bg-sunken text-muted",
  planned: "bg-gold-soft text-gold",
  done: "bg-ok-soft text-ok",
  // Lab orders.
  new: "bg-gold-soft text-gold",
  sent_to_lab: "bg-info-soft text-info",
  in_production: "bg-info-soft text-info",
  ready_for_try_in: "bg-dental-soft text-dental",
  ready_for_delivery: "bg-ok-soft text-ok",
  delivered: "bg-sunken text-foreground",
};

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusTones[status] ?? "bg-sunken text-muted"}`}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {label}
    </span>
  );
}

export function DeptBadge({ kind, label }: { kind: DepartmentKind; label: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        kind === "dental" ? "bg-dental-soft text-dental" : "bg-aesthetic-soft text-aesthetic"
      }`}
    >
      {label}
    </span>
  );
}

export function Chip({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-xs text-muted [&>svg]:size-3.5">
      {icon}
      {children}
    </span>
  );
}

const statTones = {
  gold: "bg-gold-soft text-gold",
  ok: "bg-ok-soft text-ok",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  dental: "bg-dental-soft text-dental",
  aesthetic: "bg-aesthetic-soft text-aesthetic",
};

export function Stat({
  label,
  value,
  icon,
  tone = "gold",
  hint,
  children,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  tone?: keyof typeof statTones;
  hint?: ReactNode;
  /** What the number is made of, listed under it. */
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-card p-4 shadow-soft">
      <span className={`grid size-11 shrink-0 place-items-center rounded-2xl [&>svg]:size-5 ${statTones[tone]}`}>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-muted">{label}</p>
        <p className="tabular truncate text-xl leading-snug font-semibold">{value}</p>
        {hint ? <p className="truncate text-xs text-muted">{hint}</p> : null}
        {children}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-3 rounded-3xl border border-dashed border-line bg-card/60 px-6 py-12 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-gold-soft text-gold [&>svg]:size-6">{icon}</span>
      <p className="text-sm text-muted">{title}</p>
      {children}
    </div>
  );
}

/** Pill-shaped filter group; each option is a link so the server renders the result. */
export function Segments({
  items,
  label,
}: {
  items: { href: string; label: string; active: boolean }[];
  label: string;
}) {
  return (
    <nav aria-label={label} className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-sunken p-1">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={item.active ? "page" : undefined}
          className={`rounded-xl px-3 py-1.5 text-sm sm:px-4 font-semibold whitespace-nowrap transition ${
            item.active ? "bg-card text-foreground shadow-soft" : "text-muted hover:text-foreground"
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export function Forbidden({ message }: { message: string }) {
  return <EmptyState icon={<Lock aria-hidden />} title={message} />;
}
