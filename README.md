# CityPulse AI

Дашборд умного города для Алматы: качество воздуха и трафик по районам, детекция аномалий и ИИ-диспетчер, который объясняет, что происходит и что делать.

> **EN:** Smart-city dashboard for Almaty, built at my first hackathon (AITK, April 2026, 72 teams): air quality and traffic by district, threshold-based anomaly detection, Gemini-generated action plans and an AI chat about city metrics. The hackathon version is kept under the `aitk-2026` tag; a full rebuild is in progress.

## История

Мой первый хакатон — **AITK, апрель 2026, 72 команды**. Всю работу — код, деплой и питч — делал один. Своего ноутбука тогда не было: писал на старом, не своём, без единой платной подписки на нейросети — разобрался с OpenRouter и бесплатными моделями.

Версия ровно в том виде, в каком её показывали жюри, сохранена тегом [`aitk-2026`](https://github.com/t-kobes/citypulse-ai/tree/aitk-2026). Сейчас проект проходит реновацию: из хакатонного прототипа — в полноценный сайт.

## Что умеет версия с хакатона

- **Метрики по районам** — Алатауский, Бостандыкский, Медеуский: PM2.5, скорость трафика, активные алерты. Данные обновляются каждые 15 секунд; на хакатоне реальных датчиков не было, поэтому их генерирует симулятор.
- **Детекция аномалий** — PM2.5 выше 100 или скорость ниже 15 км/ч превращаются в алерт для «ИИ-диспетчера».
- **План действий от ИИ** — Gemini разбирает каждую аномалию и предлагает, что делать городу.
- **Чат по метрикам** — можно спросить «почему в Алатауском высокий PM2.5?».
- **Trigger Demo** — кнопка, которая симулирует аномалию, чтобы показать весь путь вживую на питче.

## Стек

Node.js · Express 5 · Supabase (PostgreSQL) · Gemini API · Chart.js · Tailwind CSS

Интерфейс — `dashboard.html`, его отдаёт сервер. В `frontend/` — начатая версия на React 19, Vite и Recharts.

## Структура

```
server.js        Express: API и отдача дашборда
routes/          dashboard, metrics, debug (Trigger Demo), chat
services/        детекция аномалий, генератор метрик, клиент Gemini, клиент Supabase
database.sql     схема: zones, metrics_log, ai_insights
dashboard.html   интерфейс
frontend/        интерфейс на React (не закончен)
```

## Запуск локально

```bash
npm install
cp .env.example .env    # SUPABASE_URL, SUPABASE_ANON_KEY, GEMINI_API_KEY
```

Схему из `database.sql` выполнить в SQL Editor проекта Supabase, затем:

```bash
npm run seed            # стартовые данные
npm start               # http://localhost:5000
```

## Что бы я сделал сейчас иначе

- TypeScript вместо JavaScript.
- Один интерфейс вместо двух.
- Реальные данные вместо симулятора — например, открытые замеры воздуха OpenAQ.
- Ответ ИИ по строгой схеме и запасной сценарий на случай, если модель не ответила.
- Тесты и CI.

Как это выглядит через полгода — [Snow School](https://github.com/t-kobes/snow-school), DC HACK 2026, топ-3 из 50.

## Лицензия

[MIT](LICENSE)

## Автор

Тамерлан Кобес — [github.com/t-kobes](https://github.com/t-kobes) · [портфолио](https://tamerlan-portfolio.vercel.app)
