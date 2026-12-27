-- A phone notification when a new version of the app is out (Elia, 24.12). Additive: safe for the app that is live.
-- user_push.update_lang: null = send nothing (never asked, or said no); 'he' / 'en' = the person said yes, write in this language.
alter table public.user_push add column if not exists update_lang text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'user_push_update_lang_ok') then
    alter table public.user_push add constraint user_push_update_lang_ok check (update_lang in ('he', 'en'));
  end if;
end $$;

-- Sent by hand, once, after a new version is checked live:  select app_private.announce_update('1.62.0');
-- Returns how many phones it went to. Refuses the same version twice, and a second message within 20 hours.
create or replace function app_private.announce_update(p_version text) returns int
language plpgsql security definer set search_path = '' as $$
declare items jsonb; total int := 0; now_s bigint := floor(extract(epoch from now()))::bigint;
begin
  if p_version is null or p_version !~ '^[0-9]+\.[0-9]+\.[0-9]+$' then raise exception 'bad_version'; end if;
  insert into public.app_config as c (key, value) values ('update_push_last', p_version || ' ' || now_s)
  on conflict (key) do update set value = excluded.value
    where split_part(c.value, ' ', 1) <> p_version and split_part(c.value, ' ', 2)::bigint < now_s - 72000;
  if not found then raise exception 'already_sent'; end if;
  for items in
    select jsonb_agg(jsonb_build_object(
             'sub', x.sub,
             'title', case when x.update_lang = 'he' then 'יש עדכון חדש ב-Demigod' else 'New Demigod update' end,
             'body', case when x.update_lang = 'he' then 'פתחו את האפליקציה ולחצו "עדכן עכשיו" בפעמון.' else 'Open the app and tap "Update now" behind the bell.' end,
             'tag', 'update', 'url', '#/'))
    from (
      select one.sub, one.update_lang, (row_number() over () - 1) / 500 as batch
      from (select distinct on (p.sub ->> 'endpoint') p.sub, p.update_lang from public.user_push p
            where p.update_lang is not null order by p.sub ->> 'endpoint', p.updated_at desc) one
    ) x
    group by x.batch
  loop
    perform app_private.send_push(items);
    total := total + jsonb_array_length(items);
  end loop;
  return total;
end $$;
revoke all on function app_private.announce_update(text) from public, anon, authenticated;
