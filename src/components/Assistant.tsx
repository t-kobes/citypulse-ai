"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowUp, Bot, Loader2, X } from "lucide-react";

// Чат с ИИ-ассистентом ситуационного центра. Ответ приходит потоком и опирается
// на живые данные: районы, станции, погоду, дороги, инциденты.

type Message = { role: "user" | "assistant"; text: string };

const SUGGESTIONS = [
  "Что сейчас с воздухом и где хуже всего?",
  "Почему сегодня такой воздух?",
  "Сколько сейчас дают машины?",
  "Какие поручения дать службам?",
  "Подготовь сводку для акима",
];

/** **жирный** и списки «- » — без библиотеки разметки. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => {
        const item = /^\s*[-•*]\s+/.test(line);
        const parts = line.replace(/^\s*[-•*]\s+/, "").split(/(\*\*[^*]+\*\*)/g);
        const content = parts.map((p, k) =>
          p.startsWith("**") && p.endsWith("**") ? (
            <strong key={k} className="font-semibold text-ink">
              {p.slice(2, -2)}
            </strong>
          ) : (
            <Fragment key={k}>{p}</Fragment>
          ),
        );
        return item ? (
          <span key={i} className="flex gap-2 pl-0.5">
            <span className="mt-2 size-1 shrink-0 rounded-full bg-muted" />
            <span>{content}</span>
          </span>
        ) : (
          <span key={i} className={line.trim() ? "block" : "block h-2"}>
            {content}
          </span>
        );
      })}
    </>
  );
}

export function Assistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages]);

  useEffect(() => {
    if (open) field.current?.focus();
  }, [open]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || pending) return;
    const history = [...messages, { role: "user" as const, text: question }].slice(-12);
    setMessages([...history, { role: "assistant", text: "" }]);
    setInput("");
    setPending(true);

    const write = (t: string) =>
      setMessages((m) => {
        const next = [...m];
        next[next.length - 1] = { role: "assistant", text: t };
        return next;
      });

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok || !res.body) {
        write(await res.text().catch(() => "Ассистент сейчас недоступен — попробуйте через минуту."));
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        write(answer);
      }
      if (!answer.trim()) write("Не получилось ответить — попробуйте переформулировать вопрос.");
    } catch {
      write("Нет связи с ассистентом — проверьте интернет и попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed right-4 bottom-4 z-40 inline-flex items-center gap-2 rounded-full border border-line-strong bg-panel-2/95 py-2.5 pr-4 pl-3 text-sm font-medium shadow-[0_10px_40px_-10px_rgb(0_0_0/0.8)] backdrop-blur transition hover:border-accent/60 sm:right-6 sm:bottom-6"
        >
          <span className="grid size-7 place-items-center rounded-full bg-accent/15 text-accent">
            <Bot className="size-4" aria-hidden />
          </span>
          ИИ-ассистент
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="ИИ-ассистент ситуационного центра"
          className="fixed inset-x-3 bottom-3 z-50 flex h-[min(640px,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-2xl border border-line-strong bg-panel shadow-[0_20px_60px_-10px_rgb(0_0_0/0.85)] sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[420px]"
        >
          <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span className="grid size-8 place-items-center rounded-full bg-accent/15 text-accent">
                <Bot className="size-4" aria-hidden />
              </span>
              <div>
                <h2 className="text-sm font-semibold">Ассистент ситуационного центра</h2>
                <p className="text-[11px] text-faint">отвечает по живым данным: станции, погода, дороги, инциденты</p>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-md p-1 text-muted transition hover:text-ink" aria-label="Закрыть">
              <X className="size-4" />
            </button>
          </header>

          <div ref={list} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-sm text-muted">
                  Спросите о текущей ситуации: где хуже всего, почему, сколько дают машины и что поручить службам.
                </p>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => send(s)}
                      className="rounded-full border border-line-strong px-3 py-1.5 text-left text-[13px] text-ink/90 transition hover:border-accent/60 hover:text-ink"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) =>
              m.role === "user" ? (
                <div key={i} className="ml-8 rounded-2xl rounded-br-md bg-accent/15 px-3.5 py-2 text-sm text-ink">
                  {m.text}
                </div>
              ) : (
                <div key={i} className="mr-4 space-y-0.5 text-sm leading-relaxed text-ink/90">
                  {m.text ? (
                    <Rich text={m.text} />
                  ) : (
                    <span className="inline-flex items-center gap-2 text-muted">
                      <Loader2 className="size-3.5 animate-spin" aria-hidden /> смотрю данные…
                    </span>
                  )}
                </div>
              ),
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
            className="border-t border-line p-3"
          >
            <div className="flex items-end gap-2 rounded-xl border border-line-strong bg-panel-2 px-3 py-2 focus-within:border-accent/60">
              <textarea
                ref={field}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(input);
                  }
                }}
                rows={1}
                maxLength={800}
                placeholder="Спросите о воздухе в городе…"
                className="max-h-28 min-h-6 flex-1 resize-none bg-transparent text-sm text-ink outline-none placeholder:text-faint"
              />
              <button
                disabled={pending || !input.trim()}
                className="grid size-8 shrink-0 place-items-center rounded-lg bg-ink text-bg transition hover:bg-white disabled:opacity-40"
                aria-label="Отправить"
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              </button>
            </div>
            <p className="mt-2 text-center text-[10px] text-faint">Ответы формирует ИИ по данным CityPulse. Важные решения проверяйте.</p>
          </form>
        </section>
      )}
    </>
  );
}
