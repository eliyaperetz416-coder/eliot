-- 052: the weekly challenge winner is remembered (Elia 22.12: "crown + list of winners").
-- OUR DESIGN 052: every Monday 00:30 UTC the server picks, for each crew, the member who lifted the most volume in the week that just ended
-- (same rule as the app's weekly card: at least two members in the race, only numbers sent during that week, most volume first, then level,
-- then nickname) and keeps one row per crew per week for the last 8 weeks. The app shows a crown next to last week's winner for one week and a
-- list of the last 8 winners. No prize with a value (the numbers come from each phone, so only a crown that is worth nothing is safe to give).
-- Stored per row: crew, week, winner (member id + the nickname at that time), the week's volume, how many raced. Nothing else.
-- Backward compatible (a new table + a new function; the old app ignores them), safe to run twice.
create table if not exists public.crew_weekly_winners (
  group_id uuid not null references public.groups(id) on delete cascade,
  week_start date not null,
  member_id uuid not null references public.members(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 24),
  volume int not null check (volume between 1 and 500000),
  racers int not null check (racers between 2 and 500),
  primary key (group_id, week_start)
);
alter table public.crew_weekly_winners enable row level security;
revoke all on public.crew_weekly_winners from anon, authenticated;

-- p_week: any date of the week to pick (default: the week that just ended). Returns how many winners were saved. Safe to run twice.
create or replace function app_private.pick_weekly_winners(p_week date default null) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare wk date := date_trunc('week', coalesce(p_week, (now() at time zone 'UTC')::date - 7))::date; cnt int;
begin
  insert into public.crew_weekly_winners (group_id, week_start, member_id, nickname, volume, racers)
  select x.group_id, wk, x.id, x.nickname, least(round(x.vol)::int, 500000), x.n::int
  from (
    select r.*, count(*) over (partition by r.group_id) n,
           row_number() over (partition by r.group_id order by r.vol desc, r.lvl desc, lower(r.nickname), r.id) rn
    from (
      select m.group_id, m.id, m.nickname, (m.stats ->> 'weekVolume')::numeric vol,
             case when m.stats ->> 'level' ~ '^[0-9]{1,4}$' then (m.stats ->> 'level')::numeric else 0 end lvl
      from public.members m
      where m.active
        and m.stats_updated_at >= wk::timestamp at time zone 'UTC'            -- sent during that week (UTC), never an older number
        and m.stats_updated_at <  (wk + 7)::timestamp at time zone 'UTC'      -- a number sent after the week ended belongs to the new week
        and m.stats ->> 'weekVolume' ~ '^[0-9]{1,6}(\.[0-9]+)?$'
    ) r
    where r.vol > 0
  ) x
  where x.rn = 1 and x.n >= 2
  on conflict (group_id, week_start) do nothing;
  get diagnostics cnt = row_count;
  delete from public.crew_weekly_winners where week_start < wk - 49;          -- the last 8 weeks stay
  return cnt;
end $$;
revoke all on function app_private.pick_weekly_winners(date) from public, anon, authenticated;

-- The last 8 winners of your crew, newest first: [{ week, id, nickname, volume }]
create or replace function public.crew_winners(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare m public.members;
begin
  m := app_private.member_of(p_token);
  perform app_private.rate_hit(m.id, 'crew_winners', 30, interval '1 minute');
  return coalesce((select jsonb_agg(jsonb_build_object('week', w.week_start, 'id', w.member_id, 'nickname', w.nickname, 'volume', w.volume) order by w.week_start desc)
                   from (select * from public.crew_weekly_winners where group_id = m.group_id order by week_start desc limit 8) w), '[]'::jsonb);
end $$;
revoke all on function public.crew_winners(text) from public;
grant execute on function public.crew_winners(text) to anon;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'demigod-weekly-winners') then perform cron.unschedule('demigod-weekly-winners'); end if;
  perform cron.schedule('demigod-weekly-winners', '30 0 * * 1', 'select app_private.pick_weekly_winners()');
end $$;
