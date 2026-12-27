-- 055 (was 050, never shipped): (1) an index for the messages.member_id foreign key; (2) post_message's 1.5 s throttle becomes check-and-set in ONE statement.
-- OUR DESIGN (nightly 2026-12-22). Safe to run twice, backward compatible (same signature, same error codes, same return value).
-- (1) messages.member_id is ON DELETE SET NULL but had no index: every deleted member (leave, kick, account delete, daily_cleanup)
--     scanned the whole messages table. A partial index (only rows that still have a member) keeps it small. Plain CREATE INDEX
--     (not concurrently) because migrations run inside a transaction.
create index if not exists messages_member_id on public.messages (member_id) where member_id is not null;

-- (2) Before: post_message read last_post_at from a plain SELECT (member_of), compared it, and only later wrote now(): two truly
--     simultaneous calls with the same token could both pass. Now one UPDATE ... WHERE last_post_at is old enough takes the row lock,
--     so the second call waits, sees the new last_post_at and gets too_fast. Everything else (honeypot/clean_chat, trim to 500) is untouched.
do $mig$
declare def text; new_def text;
begin
  def := pg_get_functiondef('public.post_message(text,text,text)'::regprocedure);
  if def like '%last_post_at > now() - interval ''1500 milliseconds'' then raise exception ''too_fast''; end if;%' then
    new_def := replace(def,
      'if m.last_post_at is not null and m.last_post_at > now() - interval ''1500 milliseconds'' then raise exception ''too_fast''; end if;',
      'update public.members set last_post_at = now() where id = m.id and (last_post_at is null or last_post_at <= now() - interval ''1500 milliseconds''); if not found then raise exception ''too_fast''; end if;');
    new_def := replace(new_def, '  update public.members set last_post_at = now() where id = m.id;' || chr(10), '');
    execute new_def;
  end if;
end $mig$;
