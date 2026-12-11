-- 031: blank-looking characters do not make a different name (security nightly 2026-12-11, OUR DESIGN).
-- The attacker team joined a crew as "יוסי" plus one character that shows as empty space (U+2800 braille blank, U+3164 / U+FFA0
-- Hangul fillers, U+115F / U+1160, U+180E) next to the real יוסי: 028's look-alike key did not remove those, so chat and the
-- board showed two identical "יוסי". The key now also removes them and the other wide or narrow spaces, so such a name gets
-- 'nick_taken'. Same function as 028 with a longer list of removed characters; join_group is unchanged. Names already in a crew
-- are not touched. Safe to run more than once.
create or replace function app_private.nick_key(p text) returns text language sql immutable set search_path = '' as $f$
  select translate(lower(translate(
    regexp_replace(normalize(coalesce(p, ''), NFKD), '[̀-ͯ͏֑-ׇ ­ᅟᅠ᠎ -‏‪-  -⁯⠀　ㅤ︀-️﻿ﾠ\s]', '', 'g'),
    'АВЕКМНОРСТУХІЈЅаеорсуххіјѕԁԛԝһӏΑΒΕΖΗΙΚΜΝΟΡΤΥΧοιρνκ',
    'ABEKMHOPCTYXIJSaeopcyxxijsdqwhlABEZHIKMNOPTYXoipvk')),
    'i1|!0', 'llllo')
$f$;
revoke all on function app_private.nick_key(text) from public;
