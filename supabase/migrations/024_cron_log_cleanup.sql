-- 024: keep the pg_cron run log small. OUR DESIGN.
-- pg_cron writes one row to cron.job_run_details for every run and never deletes it. 'demigod-rest-alarms' runs every
-- 5 seconds (~17,000 rows a day), so by 2026-12-01 the log was 33 MB of the 51 MB database and would fill the free 500 MB
-- in about 5 months. A nightly job now keeps only the last 3 days of the log (enough to see why a job failed).
-- Only log rows are removed; no user, crew or app data is touched. Safe to run more than once.
do $$ begin
  if exists (select 1 from cron.job where jobname = 'demigod-cron-log-cleanup') then perform cron.unschedule('demigod-cron-log-cleanup'); end if;
  perform cron.schedule('demigod-cron-log-cleanup', '53 2 * * *',
    $job$delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '3 days'$job$);
end $$;
