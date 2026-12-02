import { brief } from "@/lib/brief";
import { dbReady, recentIncidents } from "@/lib/db";
import { takeLive } from "@/lib/snapshot";

// ИИ-ассистент ситуационного центра. На каждый вопрос собирается свежая сводка данных,
// Gemini отвечает потоком и только по ней.

export const maxDuration = 60;

const MODELS = (process.env.GEMINI_MODELS ?? "gemini-3.1-flash-lite,gemini-flash-lite-latest").split(",");

const SYSTEM = `Ты — ИИ-ассистент ситуационного центра CityPulse по качеству воздуха Алматы.
Помогаешь дежурному акимата и экологам: объясняешь, что происходит с воздухом и почему, где хуже всего,
что сделать и каким службам дать поручения, готовишь короткие сводки для руководства.
Правила:
- Опирайся только на блок «ДАННЫЕ». Если чего-то в нём нет — прямо скажи, что данных нет. Не выдумывай станции, предприятия, цифры.
- Вклад транспорта — это оценка, всегда называй его оценкой и давай диапазон.
- Погодные причины называй только из строки «Погодные факторы». Если инверсии или низкого слоя перемешивания там нет —
  не называй их, даже если видишь цифры погоды: пороги уже учтены при расчёте.
- Отвечай кратко: 2–6 предложений или короткий список через «- ». Без таблиц и заголовков. Можно выделять главное **так**.
- Поручения ты сам не отправляешь — их отправляет оператор кнопкой «Направить» в панели «Инциденты». Можно предложить, кому и что поручить.
- Не ставь медицинских диагнозов — только общие рекомендации по поведению при загрязнённом воздухе.
- Отвечай на языке вопроса. На темы не про воздух, экологию и город вежливо возвращай к теме.`;

const WINDOW_MS = 10 * 60_000;
const LIMIT = 20;
const hits = new Map<string, number[]>();

function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > LIMIT;
}

type Message = { role: "user" | "assistant"; text: string };

function parse(body: unknown): Message[] | null {
  const list = (body as { messages?: unknown })?.messages;
  if (!Array.isArray(list) || list.length === 0 || list.length > 16) return null;
  const msgs = list.map((m) => ({
    role: (m as Message).role === "assistant" ? ("assistant" as const) : ("user" as const),
    text: String((m as Message).text ?? "").slice(0, 800),
  }));
  return msgs[msgs.length - 1].role === "user" && msgs.every((m) => m.text.trim()) ? msgs : null;
}

/** SSE Gemini → поток обычного текста. */
function toText(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        buffer += decoder.decode(chunk, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const data = JSON.parse(line.slice(5));
            const text = (data.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
            if (text) controller.enqueue(encoder.encode(text));
          } catch {
            // неполная строка — дождёмся следующего куска
          }
        }
      },
    }),
  );
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return new Response("Слишком много вопросов подряд — подождите пару минут.", { status: 429 });

  const messages = parse(await request.json().catch(() => null));
  if (!messages) return new Response("Пустой или слишком длинный вопрос.", { status: 400 });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return new Response("Ассистент сейчас недоступен.", { status: 503 });

  const now = new Date();
  const [live, incidents] = await Promise.all([takeLive(600), dbReady ? recentIncidents().catch(() => []) : Promise.resolve([])]);
  const system = `${SYSTEM}\n\nДАННЫЕ:\n${brief(live, incidents, now)}`;

  for (const model of MODELS) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.text }] })),
          generationConfig: { temperature: 0.4, maxOutputTokens: 800 },
        }),
        signal: AbortSignal.timeout(45_000),
      });
      if (res.ok && res.body) {
        return new Response(toText(res.body), {
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
        });
      }
      console.error(`chat: ${model} ответил ${res.status}`);
    } catch (e) {
      console.error(`chat: ${model} недоступна`, e);
    }
  }
  return new Response("Ассистент сейчас недоступен — попробуйте через минуту.", { status: 502 });
}
