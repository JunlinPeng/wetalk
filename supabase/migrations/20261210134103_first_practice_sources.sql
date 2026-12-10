-- Apply after the sessions migration. Hold off concurrent session writes while
-- seeding the first-save ledger so old accounts keep their original week.
set local lock_timeout = '3s';
lock table public.sessions in share row exclusive mode;

create schema if not exists wetalk_reporting;
create table public.practice_referrals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  source text check (source in ('social', 'student_group')),
  first_saved_at timestamptz
);
alter table public.practice_referrals enable row level security;
revoke all on public.practice_referrals from public, anon, authenticated;
grant insert (user_id, source) on public.practice_referrals to authenticated;
create policy claim_own_source on public.practice_referrals for insert to authenticated
  with check (user_id = (select auth.uid()) and source is not null and first_saved_at is null);

create function public.claim_practice_source(account_id uuid, link_source text)
returns void language sql security invoker set search_path = '' as $$
  insert into public.practice_referrals (user_id, source)
    values (account_id, link_source) on conflict do nothing;
$$;
revoke all on function public.claim_practice_source(uuid, text) from public, anon;
grant execute on function public.claim_practice_source(uuid, text) to authenticated;

-- Only this trigger writes save times. Students may insert their own source
-- once, but cannot enumerate, replace, or remove anyone's ledger entry.
create function wetalk_reporting.record_first_practice()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  signup_source text;
  session_source text := new.payload ->> 'wetalk_first_source';
begin
  select raw_user_meta_data ->> 'wetalk_first_source' into signup_source
    from auth.users where id = new.user_id;
  if signup_source not in ('social', 'student_group') then signup_source := null; end if;
  if session_source not in ('social', 'student_group') then session_source := null; end if;

  insert into public.practice_referrals as referral (user_id, source, first_saved_at)
    values (new.user_id, coalesce(signup_source, session_source), statement_timestamp())
    on conflict (user_id) do update
      set first_saved_at = excluded.first_saved_at,
          source = coalesce(signup_source, referral.source, excluded.source)
      where referral.first_saved_at is null;
  return null;
end;
$$;
revoke all on function wetalk_reporting.record_first_practice() from public, anon, authenticated;

insert into public.practice_referrals (user_id, first_saved_at)
  select user_id, min(created_at) from public.sessions group by user_id;

create trigger sessions_record_first_practice after insert on public.sessions
  for each row execute function wetalk_reporting.record_first_practice();

-- This view is deliberately owner-evaluated. The reporting role can read only
-- weekly totals, with no access to the ledger, practice payloads, or identity.
create view wetalk_reporting.weekly_first_practices as
  select date_trunc('week', first_saved_at at time zone 'Asia/Shanghai')::date as week_start,
         coalesce(source, 'unknown') as source, count(*) as first_practices
    from public.practice_referrals where first_saved_at is not null
    group by 1, 2;

do $$
begin
  if not exists (select from pg_roles where rolname = 'wetalk_pilot_reader') then
    create role wetalk_pilot_reader nologin;
  end if;
end;
$$;
revoke all on schema wetalk_reporting from public, anon, authenticated;
revoke all on wetalk_reporting.weekly_first_practices from public, anon, authenticated;
grant usage on schema wetalk_reporting to wetalk_pilot_reader;
grant select on wetalk_reporting.weekly_first_practices to wetalk_pilot_reader;
