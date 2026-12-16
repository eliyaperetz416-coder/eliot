-- 037: a crew chat message has no invisible or direction characters (security nightly 2026-12-16, OUR DESIGN).
-- The attacker team showed that post_message kept zero-width and right-to-left override characters: a message made only of
-- invisible characters passed the "empty" check, and an override could make a message read differently from what it says.
-- Nicknames (023) and crew names (033) were already cleaned; chat text was not. Now the characters are removed before the
-- empty check. Line breaks stay. post_message is rebuilt from its LIVE definition (like 027/030/033). Safe to run more than once.
create or replace function app_private.clean_chat(p text) returns text language sql immutable set search_path = '' as $f$
  select regexp_replace(coalesce(p, ''), '[\u0001-\u0009\u000b-\u001f\u007f-\u009f­؜ᅟᅠ᠎​-‏ -‮⁠-⁯ㅤ﻿ﾠ￹-￻]', '', 'g')
$f$;
revoke all on function app_private.clean_chat(text) from public;

do $$
declare
  f constant regprocedure := 'public.post_message(text, text, text)'::regprocedure;
  def text := pg_get_functiondef(f);
  old constant text := 'left(trim(coalesce(p_body, '''')), 280)';
begin
  if position('clean_chat' in def) > 0 then return; end if;
  if position(old in def) = 0 then raise exception '%: body line not found', f; end if;
  execute replace(def, old, 'left(trim(app_private.clean_chat(p_body)), 280)');
end $$;
