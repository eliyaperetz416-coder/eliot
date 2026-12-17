-- 040: a nickname made only of whitespace (newline, NBSP, ideographic space ...) used to become one space
-- and pass the empty-name check. Collapse all whitespace first, then trim, and trim again after the cut.
-- Touches only app_private.clean_nick (same signature, safe to run twice).
create or replace function app_private.clean_nick(p text)
returns text language sql immutable set search_path = '' as $f$
  select btrim(left(btrim(regexp_replace(app_private.clean_chat(p), '[\s\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+', ' ', 'g')), 24))
$f$;
