-- Wartime ON (OUR DESIGN, Elia 2027-01-02). Run once, by hand, only after Elia's yes. Undo: war-off.sql.
-- 1. No morning "come and train" reminder.
-- 2. A crew of one is not removed for being quiet: nobody can write in it while the app is closed.
select cron.unschedule('demigod-morning') where exists (select 1 from cron.job where jobname = 'demigod-morning');

do $do$
declare def text; mark constant text := 'where g.created_at < now() - interval ''14 days''';
begin
  select pg_get_functiondef('app_private.daily_cleanup()'::regprocedure) into def;
  if strpos(def, 'war_hold') = 0 then
    if strpos(def, mark) = 0 then raise exception 'daily_cleanup is not as expected: nothing changed'; end if;
    execute replace(def, mark, mark || chr(10) || '    and not exists (select 1 from public.app_config where key = ''war_hold'' and value::date > current_date) -- war_hold');
  end if;
end $do$;

insert into public.app_config (key, value) values ('war_hold', 'infinity') on conflict (key) do update set value = excluded.value;
