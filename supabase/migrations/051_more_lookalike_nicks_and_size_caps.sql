-- 051: more look-alike nicknames: letters from other alphabets that draw like a plain Latin letter (security nightly 2026-12-23, OUR DESIGN).
-- Attacker D joined a crew as "ɑlex" (U+0251) next to the real "alex": nick_key (048) folded only a hand list of look-alikes.
--  1. New app_private.nick_fold(text): maps 423 more characters to their plain letter (IPA / small caps U+0250-02AF and phonetic extensions U+1D00-1D7F by
--     their Unicode names, Armenian, Greek, Cyrillic, Cherokee capitals and their small forms, negative circled / negative squared / regional-indicator
--     letters) and turns "(a)" (what NFKD makes of a parenthesized letter) into "a". Every other character of U+0250-02AF and U+1D00-1D7F that
--     has no plain letter is dropped from the key, so a nickname made only of them has an empty key and is refused (bad_nick, 044).
--     Fullwidth, mathematical (U+1D400-1D7FF) and circled letters were already folded to ASCII by NFKD.
--  2. nick_key calls nick_fold right after the NFKD step. Names already stored are not recomputed; only new joins and renames use the stricter key.
--  3. daily_cleanup also deletes app_private.rate_hits windows older than 2 days (the table only ever grew); the 047 audit cap is kept.
--  4. update_stats refuses an argument over 8192 bytes (bad_stats) and update_plan over 100000 bytes (bad_plan) before any loop runs.
--     Largest real payloads measured in the lab: stats about 2 KB (8 recent sets, all numbers at their maximum), plan about 64 KB
--     (7 days x 4 workouts x 20 exercises with 40-character ids, which is more than the app can produce in practice).
-- Backward compatible, safe to run twice, rebuilt from the live definitions with exact-one-match guards.
create or replace function app_private.nick_fold(p text) returns text language sql immutable set search_path = '' as $f$
  select regexp_replace(
    translate(regexp_replace(p, '\(([A-Za-z])\)', '\1', 'g'),
      'ɐɑɒɓɔɕɖɗɘəɚɛɜɝɞɟɠɡɢɣɥɦɨɩɪɫɬɭɯɰɱɲɳɴɵɹɺɻɼɽɾɿʀʁʂʄʇʈʊʋʌʍʎʏʐʑʗʙʚʛʜʝʞʟʠʮʯᴀᴃᴄᴅᴇᴈᴉᴊᴋᴌᴍᴎᴏᴐᴑᴒᴓᴖᴗᴘᴙᴚᴛᴜᴝᴞᴟᴠᴡᴢᵬᵭᵮᵯᵰᵱᵲᵳᵴᵵᵶᵷᵹᵼᵽᵿᶀᶁᶂᶃᶄᶅᶆᶇᶈᶉᶊᶌᶍᶎᶏᶐᶑᶒᶓᶔᶕᶖᶗᶙꜰꜱꜾꜿꝀꝁꝂꝃꝄꝅꝆꝇꝈꝉꝊꝋꝌꝍꝐꝑꝒꝓꝔꝕꝖꝗꝘꝙꝞꝟꝢꝣꝹꝺꝻꝼꝽꝾꝿꞀꞁꞂꞃꞄꞅꞆꞇꞍꞎꞐꞑꞒꞓꞔꞕꞖꞗꞘꞙꞠꞡꞢꞣꞤꞥꞦꞧꞨꞩꞪꞫꞬꞭꞮꞯꞰꞱꞲꞸꞹꞺꞻꞼꞽꞾꞿꟀꟁꟂꟃꟄꟅꟆꟇꟈꟉꟊꟐꟑꟖꟗꟘꟙꟵꟶꟺꬰꬲꬳꬴꬵꬶꬷꬸꬹꬺꬻꬽꬾꬿꭅꭆꭈꭉꭊꭋꭌꭎꭒꭖꭗꭘꭙꭚꭡꭤꭨօսոϳѵкѴՕՍհցαγυωϲϹͿͻȷүҮӀԌԚԜԍᴦꓲꓖᎪꭺᏴᏟꮯᎠꭰᎬꭼᏀꮐᎻꮋᏖꮦᎫꭻᏦꮶᏞꮮᎷꮇᏢꮲᏚꮪᎢꭲᏙꮩᎳꮃᏃꮓᏔꮤᎡꭱᎱꮁ🅐🅰🇦🅑🅱🇧🅒🅲🇨🅓🅳🇩🅔🅴🇪🅕🅵🇫🅖🅶🇬🅗🅷🇭🅘🅸🇮🅙🅹🇯🅚🅺🇰🅛🅻🇱🅜🅼🇲🅝🅽🇳🅞🅾🇴🅟🅿🇵🅠🆀🇶🅡🆁🇷🅢🆂🇸🅣🆃🇹🅤🆄🇺🅥🆅🇻🅦🆆🇼🅧🆇🇽🅨🆈🇾🅩🆉🇿',
      'aaabocddeeeeeeejgggghhiiilllmmmnnnorrrrrrrrrsjttuvvwyyzzcbeghjklqhhabcdeeijklmnoooooooprrtuuumvwzbdfmnprrstzggipubdfgklmnprsvxzaadeeeeioufscckkkkkkllllooooppppppqqqqvvzzddffgggllrrsstthlnnccchbbffggkknnrrsshegliqktjuuaaiiuuoowwcszddssggsssshhmaeeefglllmnooorrrrrrruuxxxxyearounjvkVOUhgayuwcCJcjyYIGQWgrIGAABCCDDEEGGHHIIJJKKLLMMPPSSTTVVWWZZRRRRQQAAABBBCCCDDDEEEFFFGGGHHHIIIJJJKKKLLLMMMNNNOOOPPPQQQRRRSSSTTTUUUVVVWWWXXXYYYZZZ'),
    '[\U00000264\U00000267\U0000026e\U00000276-\U00000278\U00000283\U00000285-\U00000286\U00000289\U00000292-\U00000296\U00000298\U000002a1-\U000002ad\U00001d01-\U00001d02\U00001d06\U00001d14-\U00001d15\U00001d23-\U00001d2b\U00001d2f\U00001d3b\U00001d4e\U00001d6b\U00001d7a-\U00001d7b\U00001d7e]', '', 'g')
$f$;
revoke all on function app_private.nick_fold(text) from public, anon, authenticated;

do $$
declare
  f constant regprocedure := 'app_private.nick_key(text)'::regprocedure;
  def text := pg_get_functiondef(f);
  hook constant text := 'normalize(coalesce(p, ''''), NFKD)';
begin
  if position('app_private.nick_fold' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'nick_key: NFKD hook not found'; end if;
  execute replace(def, hook, 'app_private.nick_fold(' || hook || ')');
end $$;
revoke all on function app_private.nick_key(text) from public;

do $$
declare
  f constant regprocedure := 'app_private.daily_cleanup()'::regprocedure;
  def text := pg_get_functiondef(f);
  hook constant text := E'  delete from app_private.audit_log where at < now() - interval ''30 days'';\n';
  add constant text := E'  -- OUR DESIGN 051: rate windows older than 2 days are gone (the table only grew before)\n  delete from app_private.rate_hits where window_start < now() - interval ''2 days'';\n';
begin
  if position('OUR DESIGN 051' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'daily_cleanup: audit delete line not found'; end if;
  execute replace(def, hook, hook || add);
end $$;
revoke all on function app_private.daily_cleanup() from public, anon, authenticated;

do $$
declare
  f constant regprocedure := 'public.update_stats(text, jsonb)'::regprocedure;
  def text := pg_get_functiondef(f);
  hook constant text := E'begin\n  m := app_private.member_of(p_token);';
  add constant text := E'begin\n  -- OUR DESIGN 051: a real stats object is about 2 KB; refuse a big argument before any loop runs\n  if pg_column_size(p_stats) > 8192 then raise exception ''bad_stats''; end if;\n  m := app_private.member_of(p_token);';
begin
  if position('OUR DESIGN 051' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'update_stats: begin hook not found'; end if;
  execute replace(def, hook, add);
end $$;

do $$
declare
  f constant regprocedure := 'public.update_plan(text, jsonb)'::regprocedure;
  def text := pg_get_functiondef(f);
  hook constant text := E'begin\n  m := app_private.member_of(p_token);';
  add constant text := E'begin\n  -- OUR DESIGN 051: the biggest real plan is about 64 KB; refuse a bigger argument before any loop runs\n  if pg_column_size(p_plan) > 100000 then raise exception ''bad_plan''; end if;\n  m := app_private.member_of(p_token);';
begin
  if position('OUR DESIGN 051' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, hook, ''))) / length(hook) <> 1 then raise exception 'update_plan: begin hook not found'; end if;
  execute replace(def, hook, add);
end $$;
