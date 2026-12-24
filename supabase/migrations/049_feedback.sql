-- 049: the feedback "inbox" + a morning-report figure (OUR DESIGN, Elia 2026-12-01). Additive only: a new closed table and one function; nothing existing changes.
-- A user sends a bug report, an idea or anything else from Settings (or from the "something went wrong" screen). Claude reads the new
-- ones with SQL when Elia asks (docs/REQUESTS.md). Same safety pattern as 011_exercise_requests: RLS on with no policies, the
-- function is the only way in, the phone is known only by the sha256 of a random device code, and there are daily limits.
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  device_hash text not null,
  kind text not null check (kind in ('bug', 'idea', 'other')),
  body text not null check (char_length(body) between 1 and 1000),
  app_version text not null default '' check (char_length(app_version) <= 20),
  screen text not null default '' check (char_length(screen) <= 40),
  lang text not null default 'he' check (lang in ('he', 'en')),
  status text not null default 'new' check (status in ('new', 'seen', 'done')),
  handled_at timestamptz,
  reply text not null default '' check (char_length(reply) <= 200)
);
alter table public.feedback enable row level security;
create index if not exists feedback_device on public.feedback (device_hash, created_at desc);
create index if not exists feedback_status on public.feedback (status, created_at);

create or replace function public.submit_feedback(p_device text, p_kind text, p_body text, p_version text default '', p_screen text default '', p_lang text default 'he')
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare dh text; b text := left(trim(coalesce(p_body, '')), 1000); new_id bigint;
begin
  if p_device is null or char_length(p_device) < 32 or char_length(p_device) > 128 then raise exception 'bad_token'; end if;
  if b = '' then raise exception 'bad_body'; end if;
  if coalesce(p_kind, '') not in ('bug', 'idea', 'other') then raise exception 'bad_kind'; end if;
  dh := encode(extensions.digest(p_device, 'sha256'), 'hex');
  if (select count(*) from public.feedback where device_hash = dh and created_at > now() - interval '1 day') >= 5 then raise exception 'too_many'; end if;
  if (select count(*) from public.feedback where created_at > now() - interval '1 day') >= 200 then raise exception 'server_full'; end if;
  if (select count(*) from public.feedback where status = 'new') >= 1000 then raise exception 'server_full'; end if;
  insert into public.feedback (device_hash, kind, body, app_version, screen, lang)
  values (dh, p_kind, b, left(regexp_replace(coalesce(p_version, ''), '[^0-9.]', '', 'g'), 20),
          left(regexp_replace(coalesce(p_screen, ''), '[^a-z0-9/_-]', '', 'g'), 40), case when p_lang = 'en' then 'en' else 'he' end)
  returning id into new_id;
  return new_id;
end $$;

revoke all on function public.submit_feedback(text, text, text, text, text, text) from public;
grant execute on function public.submit_feedback(text, text, text, text, text, text) to anon, authenticated;
revoke all on table public.feedback from anon, authenticated; -- the function is the only way in

-- The morning report shows how many feedback messages are waiting (Elia, 21.12: "it helps us find problems we don't notice"; OUR DESIGN).
-- One more figure in the 07:31 owner report: "משוב חדש N" = messages with status 'new'. Report only: it is not an alert and it never
-- shows the text (the text is untrusted user data; Claude reads it when Elia asks, steps in docs/REQUESTS.md).
-- Rebuilt from the live definition (same method as migration 036), so it is safe to run more than once.
do $$
declare
  def text := pg_get_functiondef('app_private.daily_report()'::regprocedure);
  a1 constant text := 'db_mb int;';
  b1 constant text := 'db_mb int; n_fb int;';
  a2 constant text := 'db_mb := (';
  b2 constant text := 'select count(*) into n_fb from public.feedback where status = ''new'';
  db_mb := (';
  a3 constant text := '|| db_mb || ''MB''';
  b3 constant text := '|| ''משוב חדש '' || n_fb || '' · '' || db_mb || ''MB''';
begin
  if position('n_fb int' in def) > 0 then return; end if;
  if position(a1 in def) = 0 or position(a2 in def) = 0 or position(a3 in def) = 0 then raise exception 'daily_report: expected lines not found'; end if;
  execute replace(replace(replace(def, a1, b1), a2, b2), a3, b3);
end $$;
