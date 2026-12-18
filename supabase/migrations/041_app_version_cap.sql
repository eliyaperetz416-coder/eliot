-- 041: user_data.app_version (and consent_version) was a free client-written text column with no size cap; every change was copied into
-- audit_log and user_data_history, so one free account could bloat the shared database (20 MB per PATCH).
-- OUR DESIGN: cap at 20 characters (real values look like 1.61.5). The CHECK is NOT VALID so old rows are not
-- rescanned; it still applies to every new insert/update. The two trigger functions also cut with left(...,20) as a
-- second layer. Backward compatible: every app version ever shipped writes a short x.y.z value. Safe to run twice.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'user_data_app_version_len' and conrelid = 'public.user_data'::regclass) then
    alter table public.user_data add constraint user_data_app_version_len check (app_version is null or length(app_version) <= 20) not valid;
  end if;
  -- same for the neighbour column consent_version (the app writes PRIVACY_VERSION, e.g. '2026-12')
  if not exists (select 1 from pg_constraint where conname = 'user_data_consent_version_len' and conrelid = 'public.user_data'::regclass) then
    alter table public.user_data add constraint user_data_consent_version_len check (consent_version is null or length(consent_version) <= 20) not valid;
  end if;
end $$;

create or replace function app_private.audit_user_data() returns trigger
language plpgsql security definer set search_path = '' as $$
declare before_n int; after_n int := app_private.data_bytes(new.data);
begin
  if tg_op = 'INSERT' then
    perform app_private.audit('data_first_save', new.user_id::text, jsonb_build_object('bytes', after_n, 'app', left(new.app_version, 20)));
    return null;
  end if;
  before_n := app_private.data_bytes(old.data);
  if new.app_version is distinct from old.app_version then
    perform app_private.audit('data_new_app', new.user_id::text, jsonb_build_object('from', left(old.app_version, 20), 'to', left(new.app_version, 20)));
  end if;
  if before_n > 2000 and after_n * 2 < before_n then
    perform app_private.audit('data_shrank', new.user_id::text, jsonb_build_object('from', before_n, 'to', after_n, 'version', new.version));
  end if;
  return null;
end $$;
revoke all on function app_private.audit_user_data() from public, anon, authenticated;

create or replace function app_private.user_data_keep() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.data is not distinct from new.data then return null; end if;
  insert into app_private.user_data_history (user_id, version, data, app_version) values (old.user_id, old.version, old.data, left(old.app_version, 20));
  delete from app_private.user_data_history h
  where h.user_id = old.user_id
    and h.id not in (select x.id from app_private.user_data_history x where x.user_id = old.user_id order by x.id desc limit 3)
    and h.id not in (select max(x.id) from app_private.user_data_history x
                     where x.user_id = old.user_id and x.saved_at > now() - interval '7 days'
                     group by (x.saved_at at time zone 'Asia/Jerusalem')::date);
  return null;
end $$;
revoke all on function app_private.user_data_keep() from public, anon, authenticated;
