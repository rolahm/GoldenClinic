const shape =
  "inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap transition duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] disabled:pointer-events-none disabled:opacity-60 active:translate-y-px active:scale-[0.98]";

const sizes = {
  md: "min-h-10 rounded-xl px-4 py-2 text-sm",
  sm: "min-h-8 rounded-lg px-3 py-1 text-xs",
};

const tones = {
  primary:
    "bg-linear-to-b from-[#e2c078] via-[#cda452] to-[#b78c38] text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_1px_2px_rgb(74_52_20/0.3),0_8px_20px_-12px_rgb(148_106_34/0.6)] hover:-translate-y-0.5 hover:brightness-[1.04] hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_2px_4px_rgb(74_52_20/0.22),0_14px_28px_-12px_rgb(148_106_34/0.7)]",
  ghost:
    "border border-line bg-card text-foreground shadow-[0_1px_2px_rgb(74_52_20/0.06)] hover:-translate-y-0.5 hover:border-gold-bright/70 hover:bg-gold-soft/50 hover:shadow-soft",
  soft: "bg-gold-soft text-gold hover:bg-[#efdfba]",
  quiet: "text-muted hover:bg-sunken hover:text-foreground",
  ok: "bg-linear-to-b from-[#36895e] to-[#2c7a54] text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_1px_2px_rgb(20_60_40/0.3)] hover:-translate-y-0.5 hover:brightness-105 hover:shadow-[0_10px_22px_-10px_rgb(44_122_84/0.65)]",
  danger: "text-danger hover:bg-danger-soft",
};

export type ButtonTone = keyof typeof tones;

export function btn(tone: ButtonTone = "primary", size: keyof typeof sizes = "md") {
  return `${shape} ${sizes[size]} ${tones[tone]}`;
}

const control =
  "w-full border border-line bg-card text-foreground outline-none transition duration-200 placeholder:text-faint hover:border-[#d8c9ab] focus:border-gold-bright focus:ring-4 focus:ring-gold-bright/15 focus:shadow-[0_2px_10px_-2px_rgb(148_106_34/0.18)]";

export const controlClass = `${control} min-h-10 rounded-xl px-3 py-2 text-sm`;

/** Prominent single input, such as a payment amount. */
export const controlLargeClass = `${control} min-h-12 rounded-2xl px-4 py-2 text-lg font-semibold`;

/** Search box with room for an icon at the start and a clear button at the end. */
export const searchClass = `${control} min-h-12 rounded-2xl py-2 ps-12 pe-12 text-sm shadow-soft`;

export const iconButtonClass =
  "grid size-8 shrink-0 place-items-center rounded-lg bg-gold-soft text-gold transition duration-200 hover:bg-[#efdfba] hover:shadow-[0_4px_10px_-4px_rgb(148_106_34/0.4)]";

export const buttonClass = btn("primary");
export const ghostClass = btn("ghost");
