-- Wartime OFF. Brings the morning reminder back. Quiet crews of one get another 14 days before the usual cleanup.
select cron.schedule('demigod-morning', '*/5 * * * *', 'select app_private.fire_morning()');
update public.app_config set value = (current_date + 14)::text where key = 'war_hold';
