-- 023: fixes from the security audit of 28.11 (Cloudflare security-audit skill, quick run). OUR DESIGN.
--  1. update_stats keeps a tier only when it is one of our ten tier ids. A member sent 'constructor' and the crew board broke for
--     everyone (the client is fixed too; this protects older phones).
--  2. Nicknames lose invisible and direction characters (zero-width space, RLO, soft hyphen ...), so nobody can look like another member.
--  3. create_group: one actor must not be able to fill the shared limits and block everyone else. The per-address limit runs first,
--     the hourly limit is 60, and the 2000 total only counts crews that are in use (2+ members) or new (under 14 days).
--  4. daily_cleanup: a crew of one with no chat for 14 days goes, even if its phone keeps opening it (opening is not activity).

create or replace function public.update_stats(p_token text, p_stats jsonb)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare m public.members; clean jsonb := '{}'::jsonb; k text; v numeric; rec jsonb := null; x jsonb; one jsonb; n int := 0;
begin
  m := app_private.member_of(p_token);
  perform app_private.rate_hit(m.id, 'update_stats', 20, interval '1 minute');
  if p_stats is null or jsonb_typeof(p_stats) <> 'object' then raise exception 'bad_stats'; end if;
  foreach k in array array['rating', 'level', 'streak', 'weekVolume', 'monthWorkouts', 'workouts', 'tierIndex'] loop
    if p_stats ? k and jsonb_typeof(p_stats -> k) = 'number' then
      v := (p_stats ->> k)::numeric;
      if v >= 0 and v <= (case k when 'rating' then 3000 when 'level' then 1000 when 'streak' then 3660 when 'weekVolume' then 500000 when 'monthWorkouts' then 93 when 'workouts' then 50000 when 'tierIndex' then 20 end) then clean := clean || jsonb_build_object(k, round(v)); end if;
    end if;
  end loop;
  if p_stats ? 'tier' and jsonb_typeof(p_stats -> 'tier') = 'string'
     and (p_stats ->> 'tier') = any (array['wood', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'champion', 'titan', 'olympian', 'greekgod']) then
    clean := clean || jsonb_build_object('tier', p_stats ->> 'tier');
  end if;
  if p_stats ? 'division' and jsonb_typeof(p_stats -> 'division') = 'string' then clean := clean || jsonb_build_object('division', left(p_stats ->> 'division', 4)); end if;
  if p_stats ? 'recent' and jsonb_typeof(p_stats -> 'recent') = 'array' then
    rec := '[]'::jsonb;
    for x in select value from jsonb_array_elements(p_stats -> 'recent') loop
      exit when n >= 8;
      if jsonb_typeof(x) = 'object' and jsonb_typeof(x -> 'w') = 'number' and jsonb_typeof(x -> 'r') = 'number' and jsonb_typeof(x -> 'e') = 'string' and jsonb_typeof(x -> 'd') = 'string' then
        one := jsonb_build_object('e', left(x ->> 'e', 60), 'n', left(coalesce(x ->> 'n', ''), 60), 'w', round((x ->> 'w')::numeric, 1), 'r', round((x ->> 'r')::numeric), 'd', left(x ->> 'd', 10));
        rec := rec || one; n := n + 1;
      end if;
    end loop;
  end if;
  update public.members set stats = clean, stats_updated_at = now(), recent = coalesce(rec, recent) where id = m.id;
  insert into public.member_history (member_id, day, rating, week_volume, month_workouts, workouts, streak, level)
  values (m.id, (now() at time zone 'Asia/Jerusalem')::date, (clean ->> 'rating')::int, (clean ->> 'weekVolume')::int, (clean ->> 'monthWorkouts')::int, (clean ->> 'workouts')::int, (clean ->> 'streak')::int, (clean ->> 'level')::int)
  on conflict (member_id, day) do update set rating = excluded.rating, week_volume = excluded.week_volume, month_workouts = excluded.month_workouts, workouts = excluded.workouts, streak = excluded.streak, level = excluded.level;
end $$;

-- a stored tier that is not ours is dropped now, so no crew board stays broken
update public.members set stats = stats - 'tier'
where stats ? 'tier' and not ((stats ->> 'tier') = any (array['wood', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'champion', 'titan', 'olympian', 'greekgod']));

create or replace function app_private.clean_nick(p text)
returns text language sql immutable set search_path = '' as $$
  select left(regexp_replace(trim(regexp_replace(coalesce(p, ''), '[­​-‏‪-‮⁠-⁤⁦-⁩﻿]', '', 'g')), '\s+', ' ', 'g'), 24)
$$;

create or replace function public.create_group(p_name text, p_nick text, p_token text, p_owner_key text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare g public.groups; m public.members; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; i int; nick text := app_private.clean_nick(p_nick); gname text := left(trim(coalesce(p_name, '')), 40); ip text := app_private.req_ip();
begin
  if p_token is null or char_length(p_token) < 32 then raise exception 'bad_token'; end if;
  if nick = '' then raise exception 'bad_nick'; end if;
  if gname = '' then raise exception 'bad_name'; end if;
  if exists (select 1 from public.members where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')) then raise exception 'already_member'; end if;
  -- the caller's own limit first, then the shared ones
  if ip is not null then perform app_private.rate_hit(md5('create_group:' || ip)::uuid, 'create_group', 3, interval '1 day'); end if;
  if (select count(*) from public.groups gg
      where gg.created_at > now() - interval '14 days'
         or (select count(*) from public.members mm where mm.group_id = gg.id and mm.active) >= 2) >= 2000 then raise exception 'server_full'; end if;
  if (select count(*) from public.groups where created_at > now() - interval '1 hour') >= 60 then raise exception 'server_full'; end if;
  loop
    c := '';
    for i in 1..8 loop c := c || substr(alphabet, 1 + get_byte(extensions.gen_random_bytes(1), 0) % 32, 1); end loop;
    exit when not exists (select 1 from public.groups where code = c);
  end loop;
  insert into public.groups (code, name) values (c, gname) returning * into g;
  insert into public.members (group_id, token_hash, nickname, is_leader) values (g.id, encode(extensions.digest(p_token, 'sha256'), 'hex'), nick, true) returning * into m;
  insert into public.messages (group_id, member_id, nickname, kind, body) values (g.id, m.id, nick, 'system', 'created');
  return jsonb_build_object('code', g.code, 'name', g.name, 'member_id', m.id);
end $$;

create or replace function app_private.daily_cleanup()
returns void language plpgsql security definer set search_path = '' as $$
declare gone uuid[];
begin
  delete from app_private.audit_log where at < now() - interval '30 days';
  delete from app_private.user_data_history h using app_private.deleted_accounts d
    where h.user_id = d.user_id and d.deleted_at < now() - interval '24 hours';
  delete from app_private.deleted_accounts where deleted_at < now() - interval '24 hours';
  delete from app_private.user_data_history h
    where not exists (select 1 from auth.users u where u.id = h.user_id)
      and not exists (select 1 from app_private.deleted_accounts d where d.user_id = h.user_id);
  -- a crew of one with no chat for 14 days (opening the screen is not activity, so a script cannot keep it alive)
  select coalesce(array_agg(g.id), '{}') into gone from public.groups g
  where g.created_at < now() - interval '14 days'
    and (select count(*) from public.members m where m.group_id = g.id and m.active) <= 1
    and not exists (select 1 from public.messages x where x.group_id = g.id and x.kind <> 'system' and x.created_at > now() - interval '14 days');
  if array_length(gone, 1) is null then return; end if;
  delete from public.push_subs where member_id in (select id from public.members where group_id = any (gone));
  delete from public.crew_gifts where member_id in (select id from public.members where group_id = any (gone));
  delete from public.crew_returns where member_id in (select id from public.members where group_id = any (gone));
  delete from public.member_history where member_id in (select id from public.members where group_id = any (gone));
  delete from public.messages where group_id = any (gone);
  delete from public.members where group_id = any (gone);
  delete from public.groups where id = any (gone);
  perform app_private.audit('crew_removed_idle', null, jsonb_build_object('groups', to_jsonb(gone)));
end $$;

-- the grants are kept by CREATE OR REPLACE; repeated here so a fresh database gets the same
revoke all on function public.update_stats(text, jsonb) from public;
grant execute on function public.update_stats(text, jsonb) to anon;
revoke all on function public.create_group(text, text, text, text) from public;
grant execute on function public.create_group(text, text, text, text) to anon, authenticated;
revoke all on function app_private.daily_cleanup() from public, anon, authenticated;
