import { ago } from "@/lib/time";
import { Clock } from "./Controls";

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#0d1424" stroke="rgb(148 163 184 / 0.28)" />
      <path d="M5 18h5l3-8 4 13 3-7h7" fill="none" stroke="#7dd3fc" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Header({ provider, takenAt, now }: { provider: string; takenAt: string; now: Date }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex items-center gap-3">
        <Logo />
        <div>
          <h1 className="text-lg leading-tight font-semibold tracking-tight">CityPulse</h1>
          <p className="text-xs text-muted">Ситуационный центр · воздух Алматы</p>
        </div>
      </div>
      <div className="flex items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-2">
          <span className="live-dot size-2 rounded-full bg-[#34d399]" />
          <span>
            {provider} · <span suppressHydrationWarning>{ago(takenAt, now)}</span>
          </span>
        </span>
        <span className="hidden h-4 w-px bg-line sm:block" />
        <span className="flex items-baseline gap-1.5">
          <span className="text-faint">Алматы</span>
          <Clock />
        </span>
      </div>
    </header>
  );
}
