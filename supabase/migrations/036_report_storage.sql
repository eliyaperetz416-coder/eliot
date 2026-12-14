-- 036: the morning report shows how full the biggest account copy is (Elia, 14.12; asked in the releases thread; OUR DESIGN).
-- One more figure in the 07:31 owner report: the biggest account copy as a % of the app's sync limit (800,000 bytes, MAX_SYNC_BYTES in
-- src/core/sync.mjs). It reads app_private.data_bytes (migration 034), which for a packed copy is the real unpacked size.
-- It counts as one alert from 70% (the same warning level the app shows in Settings). Report only: nothing in the app or the data changes.
-- The report function is rebuilt from its live definition, so this is safe to run more than once.
do $$
declare
  def text := pg_get_functiondef('app_private.daily_report()'::regprocedure);
  a1 constant text := 'n_canary int;';
  b1 constant text := 'n_canary int; fill int;';
  a2 constant text := 'db_mb := (';
  b2 constant text := 'select coalesce(round(100.0 * max(app_private.data_bytes(data)) / 800000), 0)::int into fill from public.user_data;
  db_mb := (';
  a3 constant text := '+ (n_users > 20)::int';
  b3 constant text := '+ (fill >= 70)::int + (n_users > 20)::int';
  a4 constant text := '|| '' · '' || db_mb || ''MB''';
  b4 constant text := '|| '' · מקום '' || fill || ''% · '' || db_mb || ''MB''';
begin
  if position('fill int' in def) > 0 then return; end if;
  if position('n_canary int;' in def) = 0 then raise exception 'daily_report: apply 035 first'; end if;
  if position(a2 in def) = 0 or position(a3 in def) = 0 or position(a4 in def) = 0 then raise exception 'daily_report: expected lines not found'; end if;
  execute replace(replace(replace(replace(def, a1, b1), a2, b2), a3, b3), a4, b4);
end $$;
