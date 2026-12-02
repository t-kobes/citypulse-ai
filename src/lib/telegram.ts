// Поручение дублируется в Telegram-канал дежурной смены, если задан бот.
// Без переменных окружения просто пропускаем — журнал в базе остаётся главным.

export async function notify(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8_000),
    });
    return res.ok;
  } catch (e) {
    console.error("telegram: не отправлено", e);
    return false;
  }
}
