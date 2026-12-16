begin;
alter table public.learning_email_consent_events
  drop constraint learning_email_consent_events_source_check,
  add constraint learning_email_consent_events_source_check
    check (source in ('settings','unsubscribe','signup'));

-- First email confirmation only. Never replay signup metadata at sign-in.
create or replace function public.learning_signup_email_consent()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then return new; end if;
  if new.email_confirmed_at is null or new.email is null
     or (new.raw_user_meta_data->'growvelt_learning_signup_opt_in') is distinct from 'true'::jsonb
     then return new; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('learning-consent-'||new.id::text,0));
  insert into public.learning_email_preferences(user_id,marketing_opt_in,consent_version)
    values(new.id,true,1) on conflict(user_id) do nothing;
  if found then
    insert into public.learning_email_consent_events(user_id,version,opted_in,source)
      values(new.id,1,true,'signup');
    insert into public.learning_email_consent_sync(user_id,version,opted_in)
      values(new.id,1,true);
  end if;
  return new;
end $$;
revoke all on function public.learning_signup_email_consent() from public,anon,authenticated;
drop trigger if exists learning_signup_email_consent on auth.users;
create trigger learning_signup_email_consent after insert or update of email_confirmed_at on auth.users
  for each row when (new.email_confirmed_at is not null and
    (new.raw_user_meta_data->'growvelt_learning_signup_opt_in') = 'true'::jsonb)
  execute function public.learning_signup_email_consent();
commit;
