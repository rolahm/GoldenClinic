export function BrandMark({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "size-14 rounded-2xl" : size === "sm" ? "size-9 rounded-xl" : "size-11 rounded-2xl";
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center bg-linear-to-br from-[#ecd08f] via-[#cda452] to-[#a87a2c] shadow-[inset_0_1px_0_rgb(255_255_255/0.5),0_8px_20px_-10px_rgb(205_164_82/0.9)] ${box}`}
    >
      <svg viewBox="0 0 24 24" className="size-[55%] text-ink" fill="currentColor">
        <path d="M12 2.5c.4 4.9 2.6 7.1 7.5 7.5-4.9.4-7.1 2.6-7.5 7.5-.4-4.9-2.6-7.1-7.5-7.5 4.9-.4 7.1-2.6 7.5-7.5Z" />
        <path d="M18.5 15.5c.2 2 1 2.8 3 3-2 .2-2.8 1-3 3-.2-2-1-2.8-3-3 2-.2 2.8-1 3-3Z" opacity=".7" />
      </svg>
    </span>
  );
}
