-- 043: a packed account copy must claim a believable size (security nightly 2026-12-18, OUR DESIGN).
-- A 50 KB packed copy claiming 36 MB unpacked to 13 million tiny arrays and ran the phone out of memory at every sign-in.
-- Now the server refuses a packed copy whose claimed "bytes" is not a number, or is above 16,000,000, or is above 60 times the
-- stored "z" text (octets). Real accounts unpack to 2.5 MB per 1000 workouts and pack 5 to 20 times; the real limit is the 800 KB
-- packed row (the 1 MB row check), so old apps write real values and are not affected. The app also counts values (see sync.mjs).
-- A trigger (not a check constraint) so that only a CHANGE of "data" is judged: a row stored before this migration that is over the
-- limits can still get unrelated updates (app_version, consent_at, ...) and is never blocked; rewriting its data must pass.
-- Safe to run twice. The trigger function runs as the writing user and only reads NEW/OLD.
alter table public.user_data drop constraint if exists user_data_packed_ratio;
drop function if exists app_private.packed_ok(jsonb);
create or replace function app_private.user_data_packed_check() returns trigger
language plpgsql as $f$
begin
  if tg_op = 'UPDATE' and new.data is not distinct from old.data then return new; end if;
  if coalesce(jsonb_typeof(new.data) = 'object', false) and new.data ->> 'packed' is not distinct from 'gzip-b64-1' then
    if not (coalesce(jsonb_typeof(new.data -> 'bytes') = 'number', false)
        and coalesce(jsonb_typeof(new.data -> 'z') = 'string', false)
        and (new.data ->> 'bytes')::numeric between 0 and 16000000
        and (new.data ->> 'bytes')::numeric <= 60 * greatest(octet_length(new.data ->> 'z'), 1)) then
      raise exception 'packed_ratio' using errcode = '23514';
    end if;
  end if;
  return new;
end $f$;
drop trigger if exists user_data_packed_ratio on public.user_data;
create trigger user_data_packed_ratio before insert or update on public.user_data
  for each row execute function app_private.user_data_packed_check();
