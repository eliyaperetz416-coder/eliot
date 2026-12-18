-- 042: a nickname or chat message must contain at least one visible character (security nightly 2026-12-18, OUR DESIGN).
-- The attacker team showed that characters missing from the removal list in 038 (U+180F, U+1BCA0-1BCA3, U+070F,
-- U+13430-13438, the Arabic number signs U+0600-0605 / U+06DD / U+08E2) still pass and render as nothing, so a nickname or
-- a chat message could look blank or identical to another one. Two changes, both inside app_private.clean_chat:
--  1. the missing characters are removed too;
--  2. LASTING RULE: after cleaning, the text must contain at least one visible character (a letter, a number, punctuation,
--     a symbol or an emoji, listed as explicit ranges so it does not depend on the database locale). If it has none,
--     clean_chat returns the empty text, and the existing "empty message" / "bad_nick" checks refuse it. So a character
--     nobody listed yet can no longer make a blank name or blank chat row.
--  3. round 2: U+1680 is no longer counted as visible (a message of only U+1680 was blank), U+13439-1343F, U+0890-0891,
--     U+110BD and U+110CD are removed too, and clean_group_name (033) now uses clean_chat first, so a crew name has the same
--     visible-character rule (an empty result keeps the existing empty-name error in create_group / rename_group).
-- clean_nick (040) and post_message (037) call clean_chat, so they need no change. Safe to run more than once.
create or replace function app_private.clean_chat(p text) returns text language sql immutable set search_path = '' as $f$
  select case when c ~ '[[:alnum:]\u0021-\u007e\u00a1-\u00ac\u00ae-\u05ff\u0606-\u06dc\u06de-\u08e1\u08e3-\u115e\u1161-\u167f\u1681-\u17b3\u17b6-\u180a\u1810-\u1fff\u2010-\u2027\u2030-\u205e\u20a0-\u20cf\u2100-\u2bff\u2e00-\u2fff\u3001-\u3163\u3165-\ud7ff\uf900-\ufdff\ufe30-\ufe6f\uff01-\uff9f\uffe0-\uffee\U00010000-\U000134ff\U00013500-\U000dffff]' then c else '' end
  from (select regexp_replace(coalesce(p, ''), '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u034f\u0600-\u0605\u061c\u06dd\u070f\u0890\u0891\u08e2\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff9-\ufffc\U000110bd\U000110cd\U0001bca0-\U0001bca3\U00013430-\U0001343f\U0001d159\U0001d173-\U0001d17a\U000e0000-\U000e007f\U000e0100-\U000e01ef]', '', 'g') as c) s
$f$;
revoke all on function app_private.clean_chat(text) from public;
create or replace function app_private.clean_group_name(p text) returns text language sql immutable set search_path = '' as $f$
  select left(btrim(regexp_replace(app_private.clean_chat(p), '\s+', ' ', 'g')), 40)
$f$;
revoke all on function app_private.clean_group_name(text) from public;
