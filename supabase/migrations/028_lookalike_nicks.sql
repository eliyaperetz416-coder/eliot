-- 028: no look-alike nicknames in a crew (security nightly 2026-12-09, OUR DESIGN).
-- The attacker team showed that a member could join as "Yоssi" (Cyrillic о) or "Yossi" plus an invisible mark next to the
-- real Yossi: the only check was lower(nickname), so crew-mates could not tell the two apart and the copy could post
-- "I quit, remove me" under the friend's name.
-- Now join_group compares a look-alike key: Unicode NFKD, accents/marks and Hebrew points removed, Cyrillic and Greek letters
-- that look Latin turned into the Latin letter, lower case, and i/1/| -> l, 0 -> o. A new name whose key matches someone in the
-- crew gets the existing 'nick_taken' ("name taken"). Existing names are not touched. join_group is rebuilt from its LIVE
-- definition with the check line replaced (like 012/026). Safe to run more than once.
create or replace function app_private.nick_key(p text) returns text language sql immutable set search_path = '' as $f$
  select translate(lower(translate(
    regexp_replace(normalize(coalesce(p, ''), NFKD), '[̀-ͯ͏֑-ׇ­​-‏‪-‮⁠-⁯︀-️﻿\s]', '', 'g'),
    'АВЕКМНОРСТУХІЈЅаеорсуххіјѕԁԛԝһӏΑΒΕΖΗΙΚΜΝΟΡΤΥΧοιρνκ',
    'ABEKMHOPCTYXIJSaeopcyxxijsdqwhlABEZHIKMNOPTYXoipvk')),
    'i1|!0', 'llllo')
$f$;
revoke all on function app_private.nick_key(text) from public;

do $$
declare
  def text;
  hook constant text := 'lower(nickname) = lower(nick)';
begin
  def := pg_get_functiondef('public.join_group(text, text, text)'::regprocedure);
  if position('nick_key' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'join_group: nickname check not found'; end if;
  execute replace(def, hook, '(lower(nickname) = lower(nick) or app_private.nick_key(nickname) = app_private.nick_key(nick))');
end $$;
