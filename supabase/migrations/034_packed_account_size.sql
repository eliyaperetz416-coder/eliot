-- 034: the "data shrank" alarm reads the real size of a packed account copy (sync space, 2026-12-13, OUR DESIGN).
-- From this release the app sends its account copy gzip-compressed (about 9x smaller) inside the same jsonb row:
--   { "packed": "gzip-b64-1", "workouts": "packed", "bytes": <unpacked size>, "z": "<base64>" }
-- The server cannot unpack gzip, so without this every account's first packed save would look like it lost 90% of its data
-- and raise a false "data_shrank" in the morning report. Now the alarm compares unpacked sizes: the "bytes" the app reports
-- for a packed copy, and the text size for a plain one (older apps). The 1 MB limit itself (020) is unchanged and still
-- counts what is really stored. "bytes" is only used for this alarm, so a wrong value cannot let more data in.
-- Backward compatible: plain copies from the live app are measured exactly as before. Safe to run more than once.
create or replace function app_private.data_bytes(d jsonb) returns int
language sql immutable set search_path = '' as $f$
  select case
    when jsonb_typeof(d) = 'object' and d ->> 'packed' = 'gzip-b64-1' and jsonb_typeof(d -> 'bytes') = 'number'
         and (d ->> 'bytes')::numeric between 0 and 100000000
      then (d ->> 'bytes')::numeric::int
    else octet_length(d::text)
  end
$f$;
revoke all on function app_private.data_bytes(jsonb) from public, anon, authenticated;

create or replace function app_private.audit_user_data() returns trigger
language plpgsql security definer set search_path = '' as $$
declare before_n int; after_n int := app_private.data_bytes(new.data);
begin
  if tg_op = 'INSERT' then
    perform app_private.audit('data_first_save', new.user_id::text, jsonb_build_object('bytes', after_n, 'app', new.app_version));
    return null;
  end if;
  before_n := app_private.data_bytes(old.data);
  if new.app_version is distinct from old.app_version then
    perform app_private.audit('data_new_app', new.user_id::text, jsonb_build_object('from', old.app_version, 'to', new.app_version));
  end if;
  if before_n > 2000 and after_n * 2 < before_n then
    perform app_private.audit('data_shrank', new.user_id::text, jsonb_build_object('from', before_n, 'to', after_n, 'version', new.version));
  end if;
  return null;
end $$;
revoke all on function app_private.audit_user_data() from public, anon, authenticated;
