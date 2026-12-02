import { levelOf } from "@/lib/aqi";

// Общие кирпичики интерфейса.

export function Panel({
  title,
  aside,
  children,
  className = "",
}: {
  title?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-panel/80 backdrop-blur-sm ${className}`}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="text-[13px] font-medium tracking-wide text-muted uppercase">{title}</h2>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

/** Индекс AQI с цветом уровня. */
export function AqiBadge({ aqi, size = "md" }: { aqi: number; size?: "sm" | "md" | "lg" }) {
  const level = levelOf(aqi);
  const cls =
    size === "lg" ? "px-3 py-1 text-2xl" : size === "sm" ? "min-w-9 px-1.5 py-0.5 text-xs" : "min-w-11 px-2 py-0.5 text-sm";
  return (
    <span
      className={`num inline-flex items-center justify-center rounded-md font-semibold ${cls}`}
      style={{ background: `${level.color}22`, color: level.color, boxShadow: `inset 0 0 0 1px ${level.color}55` }}
      title={level.label}
    >
      {aqi}
    </span>
  );
}

export function LevelLabel({ aqi }: { aqi: number }) {
  const level = levelOf(aqi);
  return (
    <span className="inline-flex items-center gap-1.5 text-sm" style={{ color: level.color }}>
      <span className="size-2 rounded-full" style={{ background: level.color }} />
      {level.label}
    </span>
  );
}
