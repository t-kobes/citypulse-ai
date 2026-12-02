-- Сбор данных раз в 10 минут: pg_cron вызывает /api/collect.
-- Секрет лежит в Supabase Vault под именем citypulse_cron_secret и в репозиторий не попадает:
--   select vault.create_secret('<CRON_SECRET>', 'citypulse_cron_secret');

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'citypulse-collect',
  '*/10 * * * *',
  $$
  select net.http_post(
    url := 'https://city-pulseai.vercel.app/api/collect',
    headers := jsonb_build_object(
      'authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'citypulse_cron_secret'),
      'content-type', 'application/json'
    ),
    timeout_milliseconds := 30000
  );
  $$
);

-- история нужна за неделю, храним месяц
select cron.schedule(
  'citypulse-retention',
  '15 3 * * *',
  $$ delete from public.city_readings where taken_at < now() - interval '30 days' $$
);
