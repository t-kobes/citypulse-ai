-- CityPulse: показания по районам, инциденты и поручения службам.
-- RLS включён без политик: таблицы читает и пишет только сервер по секретному ключу.

create table if not exists public.city_readings (
  id bigint generated always as identity primary key,
  taken_at timestamptz not null,
  district text not null,
  aqi smallint not null check (aqi between 0 and 999),
  pm25 numeric(6, 1) not null,
  stations smallint not null default 0,
  source text not null check (source in ('stations', 'model')),
  unique (district, taken_at)
);

create index if not exists city_readings_taken_at_idx on public.city_readings (taken_at desc);

create table if not exists public.city_incidents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('pollution', 'forecast', 'drill')),
  district text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  aqi smallint not null,
  pm25 numeric(6, 1) not null,
  peak_aqi smallint not null,
  opened_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text check (resolved_by in ('data', 'operator', 'expired')),
  -- учения закрываются сами в этот момент
  expires_at timestamptz,
  -- окно смога для прогнозного инцидента, локальное время Алматы
  window_start text,
  window_end text,
  analysis jsonb
);

-- в одном районе не больше одного открытого инцидента каждого типа
create unique index if not exists city_incidents_one_open on public.city_incidents (kind, district) where status = 'open';
create index if not exists city_incidents_opened_idx on public.city_incidents (opened_at desc);

create table if not exists public.city_dispatches (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.city_incidents (id) on delete cascade,
  service text not null check (service in ('eco', 'education', 'health', 'utilities', 'emergency')),
  message text not null,
  status text not null default 'sent' check (status in ('sent', 'accepted', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- одной службе — одно поручение по инциденту
  unique (incident_id, service)
);

alter table public.city_readings enable row level security;
alter table public.city_incidents enable row level security;
alter table public.city_dispatches enable row level security;

-- почасовая история по городу за неделю; security_invoker — чтобы действовал RLS таблицы
create or replace view public.city_hourly with (security_invoker = true) as
select
  date_trunc('hour', taken_at) as hour,
  round(avg(aqi))::smallint as aqi,
  round(avg(pm25), 1) as pm25
from public.city_readings
where taken_at > now() - interval '7 days'
group by 1
order by 1;
