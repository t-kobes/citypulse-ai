-- Линия «станции» на графике должна строиться только по районам, где есть станции:
-- районы на модели CAMS в неё не входят.
create or replace view public.city_hourly with (security_invoker = true) as
select
  date_trunc('hour', taken_at) as hour,
  round(avg(aqi))::smallint as aqi,
  round(avg(pm25), 1) as pm25
from public.city_readings
where taken_at > now() - interval '7 days'
  and source = 'stations'
group by 1
order by 1;
