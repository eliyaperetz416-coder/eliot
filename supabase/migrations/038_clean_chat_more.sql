-- 038: more invisible characters are removed from chat text and nicknames (security nightly 2026-12-17, OUR DESIGN).
-- Migration 037 removed zero-width, control and direction characters from chat messages, but the attacker team found
-- characters that still render as nothing: Unicode tag characters, the braille blank, variation selectors, the combining
-- grapheme joiner, Khmer and Mongolian invisibles, musical-symbol format characters and the object replacement character.
-- A message made only of them passed the empty check and could fill the 500-message history with blank rows.
-- Now they are removed too (the empty check then refuses such a message), and nicknames get the same cleaning.
-- Rebuilt with create or replace (the callers use the function name). Safe to run more than once.
create or replace function app_private.clean_chat(p text) returns text language sql immutable set search_path = '' as $f$
  select regexp_replace(coalesce(p, ''), '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffc\U0001d159\U0001d173-\U0001d17a\U000e0000-\U000e007f\U000e0100-\U000e01ef]', '', 'g')
$f$;
revoke all on function app_private.clean_chat(text) from public;

create or replace function app_private.clean_nick(p text)
returns text language sql immutable set search_path = '' as $f$
  select left(regexp_replace(trim(app_private.clean_chat(p)), '\s+', ' ', 'g'), 24)
$f$;
