"use client";

import type { ReactNode } from "react";
import { Link, usePathname } from "@/i18n/navigation";

const variants = {
  side: {
    base: "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 [&>svg]:size-[18px]",
    idle: "text-[#cfc2ae] hover:bg-white/5 hover:text-white",
    active:
      "bg-linear-to-b from-[#dbb76c] to-[#c49a45] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.35),0_6px_16px_-8px_rgb(205_164_82/0.9)]",
  },
  tab: {
    base: "relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11px] font-semibold transition-colors duration-200 [&>svg]:size-5",
    idle: "text-muted",
    active:
      "text-gold after:absolute after:inset-x-5 after:top-0 after:h-[3px] after:rounded-b-full after:bg-linear-to-r after:from-[#dbb76c] after:to-[#c49a45]",
  },
  row: {
    base: "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium transition-all duration-200 [&>svg]:size-5",
    idle: "text-foreground hover:bg-sunken",
    active: "bg-gold-soft text-gold",
  },
};

export function NavLink({
  href,
  label,
  icon,
  variant,
}: {
  href: string;
  label: string;
  icon: ReactNode;
  variant: keyof typeof variants;
}) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  const style = variants[variant];
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`${style.base} ${active ? style.active : style.idle}`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </Link>
  );
}
