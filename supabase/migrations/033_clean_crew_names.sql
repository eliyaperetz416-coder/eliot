-- 033: a crew name is one plain line (security nightly 2026-12-12, OUR DESIGN).
-- The attacker team showed that a leader could put line breaks and right-to-left override characters in the crew name.
-- Every member's app copies the name into the invite text, so another member who tapped "Invite" sent out a message
-- with the attacker's own link line in it, under their own name. Nicknames were already cleaned; crew names were not.
-- Now create_group and rename_group clean the name: control, invisible and direction characters are removed and every
-- run of spaces or line breaks becomes one space. Names already stored are cleaned the same way.
-- The two functions are rebuilt from their LIVE definition (like 027/030). Safe to run more than once.
create or replace function app_private.clean_group_name(p text) returns text language sql immutable set search_path = '' as $f$
  select left(btrim(regexp_replace(
    regexp_replace(coalesce(p, ''), '[\u0000-\u0008\u000e-\u001f\u007f-\u009f­؜ᅟᅠ᠎​-‏ -‮⁠-⁯ㅤ﻿ﾠ￹-￻]', '', 'g'),
    '\s+', ' ', 'g')), 40)
$f$;
revoke all on function app_private.clean_group_name(text) from public;

do $$
declare
  f regprocedure;
  def text;
  old constant text := 'left(trim(coalesce(p_name, '''')), 40)';
begin
  foreach f in array array['public.rename_group(text, text)'::regprocedure, 'public.create_group(text, text, text, text)'::regprocedure] loop
    def := pg_get_functiondef(f);
    if position('clean_group_name' in def) > 0 then continue; end if;
    if position(old in def) = 0 then raise exception '%: name line not found', f; end if;
    execute replace(def, old, 'app_private.clean_group_name(p_name)');
  end loop;
end $$;

update public.groups set name = app_private.clean_group_name(name)
 where name is distinct from app_private.clean_group_name(name) and app_private.clean_group_name(name) <> '';
