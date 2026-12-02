"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { Send, Check, Siren, Loader2 } from "lucide-react";
import { advanceDispatch, dispatchService, finishDrill, startDrill, type ActionState } from "@/app/actions";
import type { DispatchStatus } from "@/lib/db";

// Интерактивные части: поручения, статусы, учения, автообновление.

export function DispatchButton({ incident, service }: { incident: string; service: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(dispatchService, null);
  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="incident" value={incident} />
      <input type="hidden" name="service" value={service} />
      <button
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3 py-1.5 text-[13px] font-semibold text-bg transition hover:bg-white disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Send className="size-3.5" aria-hidden />}
        Направить
      </button>
      {state && !state.ok && <p className="mt-1 text-xs text-[#fb923c]">{state.message}</p>}
    </form>
  );
}

const STATUS: Record<DispatchStatus, { label: string; next: string | null; color: string }> = {
  sent: { label: "Отправлено", next: "Принято", color: "#7dd3fc" },
  accepted: { label: "Принято", next: "Выполнено", color: "#facc15" },
  done: { label: "Выполнено", next: null, color: "#34d399" },
};

function Pending({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      className="inline-flex items-center gap-1 rounded-md border border-line-strong px-2 py-1 text-xs text-muted transition hover:border-ink/60 hover:text-ink disabled:opacity-50"
    >
      {pending ? <Loader2 className="size-3 animate-spin" aria-hidden /> : <Check className="size-3" aria-hidden />}
      {children}
    </button>
  );
}

export function DispatchStatusControl({ id, status }: { id: string; status: DispatchStatus }) {
  const s = STATUS[status];
  return (
    <div className="flex shrink-0 items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: s.color }}>
        <span className="size-1.5 rounded-full" style={{ background: s.color }} />
        {s.label}
      </span>
      {s.next && (
        <form action={advanceDispatch}>
          <input type="hidden" name="dispatch" value={id} />
          <input type="hidden" name="status" value={status} />
          <Pending>{s.next}</Pending>
        </form>
      )}
    </div>
  );
}

export function FinishDrill({ incident }: { incident: string }) {
  return (
    <form action={finishDrill}>
      <input type="hidden" name="incident" value={incident} />
      <Pending>Завершить учения</Pending>
    </form>
  );
}

export function DrillControl({ districts }: { districts: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(startDrill, null);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-2.5 py-1 text-xs font-medium text-muted transition hover:border-ink/60 hover:text-ink"
      >
        <Siren className="size-3.5" aria-hidden /> Учения
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-2">
      <select
        name="district"
        defaultValue="medeu"
        className="rounded-lg border border-line-strong bg-panel-2 px-2 py-1 text-xs text-ink outline-none focus:border-accent"
        aria-label="Район для учений"
      >
        {districts.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
      <button
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#f43f5e] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#fb5875] disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Siren className="size-3.5" aria-hidden />}
        Начать
      </button>
      {state && <p className={`w-full text-right text-xs ${state.ok ? "text-[#34d399]" : "text-[#fb923c]"}`}>{state.message}</p>}
    </form>
  );
}

/** Экран ситуационного центра обновляется сам раз в две минуты, пока вкладка открыта. */
export function AutoRefresh({ seconds = 120 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

export function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 20_000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="num text-sm font-medium text-ink" suppressHydrationWarning>
      {now ? new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Almaty", hour: "2-digit", minute: "2-digit" }).format(now) : "—:—"}
    </span>
  );
}
