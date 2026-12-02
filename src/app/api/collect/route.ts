import { collect } from "@/lib/collect";

// Точка для pg_cron в Supabase: раз в 10 минут POST с секретом в заголовке.

export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return Response.json(await collect());
  } catch (e) {
    console.error("collect:", e);
    return Response.json({ error: "collect failed" }, { status: 500 });
  }
}
