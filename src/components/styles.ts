const shape =
  "inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap transition disabled:pointer-events-none disabled:opacity-60 active:translate-y-px";

const sizes = {
  md: "min-h-10 rounded-xl px-4 py-2 text-sm",
  sm: "min-h-8 rounded-lg px-3 py-1 text-xs",
};

const tones = {
  primary:
    "bg-linear-to-b from-[#dbb76c] to-[#c49a45] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.4),0_1px_2px_rgb(74_52_20/0.25)] hover:brightness-105",
  ghost: "border border-line bg-card text-foreground hover:border-gold-bright/70 hover:bg-gold-soft/50",
  soft: "bg-gold-soft text-gold hover:bg-[#efdfba]",
  quiet: "text-muted hover:bg-sunken hover:text-foreground",
  ok: "bg-ok text-white shadow-[0_1px_2px_rgb(20_60_40/0.3)] hover:brightness-110",
  danger: "text-danger hover:bg-danger-soft",
};

export type ButtonTone = keyof typeof tones;

export function btn(tone: ButtonTone = "primary", size: keyof typeof sizes = "md") {
  return `${shape} ${sizes[size]} ${tones[tone]}`;
}

const control =
  "w-full border border-line bg-card text-foreground outline-none transition placeholder:text-faint focus:border-gold-bright focus:ring-4 focus:ring-gold-bright/20";

export const controlClass = `${control} min-h-10 rounded-xl px-3 py-2 text-sm`;

/** Prominent single input, such as a payment amount. */
export const controlLargeClass = `${control} min-h-12 rounded-2xl px-4 py-2 text-lg font-semibold`;

/** Search box with room for an icon at the start and a clear button at the end. */
export const searchClass = `${control} min-h-12 rounded-2xl py-2 ps-12 pe-12 text-sm shadow-soft`;

export const iconButtonClass =
  "grid size-8 shrink-0 place-items-center rounded-lg bg-gold-soft text-gold transition hover:bg-[#efdfba]";

export const buttonClass = btn("primary");
export const ghostClass = btn("ghost");
