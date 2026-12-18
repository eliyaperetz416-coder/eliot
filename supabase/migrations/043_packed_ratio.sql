-- 043: a packed account copy must claim a believable size (security nightly 2026-12-18, OUR DESIGN).
-- A 50 KB packed copy claiming 36 MB unpacked to 13 million tiny arrays and ran the phone out of memory at every sign-in.
-- Now the server refuses a packed copy whose claimed "bytes" is above 1,000,000 or above 60 times the stored "z" text
-- (real copies pack 5 to 20 times; the app limit is 800,000). Old apps write real ratios, so they are not affected.
-- NOT VALID: only new writes are checked, existing rows are left alone (the app now refuses to unpack them anyway).
-- Written inline (no helper function) because a check constraint runs as the writing user. Safe to run twice.
drop function if exists app_private.packed_ok(jsonb);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'user_data_packed_ratio') then
    alter table public.user_data add constraint user_data_packed_ratio check (
      jsonb_typeof(data) <> 'object' or data ->> 'packed' is distinct from 'gzip-b64-1'
      or (jsonb_typeof(data -> 'bytes') = 'number' and jsonb_typeof(data -> 'z') = 'string'
          and (data ->> 'bytes')::numeric between 0 and 1000000
          and (data ->> 'bytes')::numeric <= 60 * greatest(octet_length(data ->> 'z'), 1))
    ) not valid;
  end if;
end $$;
