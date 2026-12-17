-- 039: the size a packed account copy claims must be plausible (security nightly 2026-12-17, OUR DESIGN).
-- app_private.data_bytes (034) trusted the "bytes" the app writes into a packed copy, up to 100 MB. Any signed-in user could
-- write a tiny copy claiming 100 MB and make the morning report show "space 12500%" and raise a false storage alert,
-- or claim a tiny size after a big one to forge the "data shrank" alarm. Now the claim counts only up to 60 times the size
-- really stored (real copies pack about 5 to 20 times) and never above the app's own limit of 800,000 bytes.
-- The 1 MB limit (020) is unchanged. Safe to run more than once.
create or replace function app_private.data_bytes(d jsonb) returns int
language sql immutable set search_path = '' as $f$
  select case
    when jsonb_typeof(d) = 'object' and d ->> 'packed' = 'gzip-b64-1' and jsonb_typeof(d -> 'bytes') = 'number'
         and (d ->> 'bytes')::numeric between 0 and 100000000
      then least((d ->> 'bytes')::numeric, 800000, octet_length(d::text) * 60)::int
    else octet_length(d::text)
  end
$f$;
revoke all on function app_private.data_bytes(jsonb) from public, anon, authenticated;
