// MapLibre 6 грузит веб-воркер отдельным файлом рядом с модулем. Бандлер его не выкладывает,
// поэтому перед dev и build кладём воркер в public/ и указываем адрес явно (setWorkerUrl).
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public", { recursive: true });
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "public/maplibre-gl-worker.mjs");
