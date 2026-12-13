begin;
set local lock_timeout='3s';
-- The previous decision is private. It is never part of an applicant response.
create table public.instructor_reapplication_history (
  applicant uuid not null references public.profiles(id) on delete cascade,
  previous_review_at timestamptz not null,
  previous_reviewer uuid,
  previous_note text,
  previous_status text not null check (previous_status='rejected'),
  resubmitted_at timestamptz not null default now(),
  primary key(applicant, previous_review_at)
);
alter table public.instructor_reapplication_history enable row level security;
revoke all on public.instructor_reapplication_history from public,anon,authenticated;

create function public.reapply_own_instructor_application(
  p_reviewed_at timestamptz,
  p_country text,p_phone text,p_headline text,p_expertise text[],p_years_experience smallint,
  p_teaching_experience text,p_bio text,p_motivation text,p_portfolio_url text default null
)
returns table(approval_status text,created_at timestamptz)
language plpgsql security definer set search_path to '' as $function$
declare
  prior public.instructor_profiles; alert_id_value uuid;
  country_value text:=nullif(btrim(p_country),''); phone_value text:=nullif(btrim(p_phone),'');
  headline_value text:=nullif(btrim(p_headline),''); teaching_value text:=nullif(btrim(p_teaching_experience),'');
  bio_value text:=nullif(btrim(p_bio),''); motivation_value text:=nullif(btrim(p_motivation),''); portfolio_value text:=nullif(btrim(p_portfolio_url),'');
  expertise_value text[]:=array(select distinct btrim(item) from unnest(coalesce(p_expertise,array[]::text[])) item where btrim(item)<>'' order by btrim(item));
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if not exists(select 1 from public.profiles profile where profile.id=auth.uid()) then raise exception 'Learning profile is not ready' using errcode='P0002'; end if;
  if country_value is null or char_length(country_value) not between 2 and 100
    or headline_value is null or char_length(headline_value) not between 2 and 160
    or coalesce(array_length(expertise_value,1),0) not between 1 and 12
    or p_years_experience is null or p_years_experience not between 0 and 60
    or teaching_value is null or char_length(teaching_value) not between 2 and 1500
    or bio_value is null or char_length(bio_value) not between 2 and 2000
    or motivation_value is null or char_length(motivation_value) not between 2 and 1500
    or (phone_value is not null and char_length(phone_value) not between 3 and 32)
    or (portfolio_value is not null and (char_length(portfolio_value)>500 or portfolio_value !~ '^https?://[^[:space:]]+$'))
  then raise exception 'Instructor application details are invalid' using errcode='22023'; end if;


  select * into prior from public.instructor_profiles where user_id=auth.uid() for update;
  if not found or prior.approval_status is distinct from 'rejected'
    or prior.reviewed_at is distinct from p_reviewed_at or p_reviewed_at is null then
    raise exception 'Application changed' using errcode='PT409';
  end if;

  insert into public.instructor_reapplication_history(applicant,previous_review_at,previous_reviewer,previous_note,previous_status)
    values(auth.uid(),prior.reviewed_at,prior.reviewed_by,prior.review_note,prior.approval_status);
  update public.instructor_profiles set
    headline=headline_value, bio=bio_value, expertise=expertise_value, country=country_value,
    phone=phone_value, years_experience=p_years_experience, teaching_experience=teaching_value,
    motivation=motivation_value, portfolio_url=portfolio_value,
    approval_status='pending',reviewed_at=null,reviewed_by=null,review_note=null,updated_at=now()
    where user_id=auth.uid();

  -- The original notification trigger only runs on insert.
  insert into public.learning_admin_submission_alerts(kind,source_id,source_version,actor_id)
    values('instructor',auth.uid()::text,'reapply-'||prior.reviewed_at::text,auth.uid()) returning id into alert_id_value;
  insert into public.learning_admin_submission_deliveries(alert_id,recipient)
    values(alert_id_value,'owner'),(alert_id_value,'admin');

  return query select a.approval_status,a.created_at from public.instructor_profiles a where a.user_id=auth.uid();
end;$function$;
revoke all on function public.reapply_own_instructor_application(timestamptz,text,text,text,text[],smallint,text,text,text,text) from public,anon;
grant execute on function public.reapply_own_instructor_application(timestamptz,text,text,text,text[],smallint,text,text,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
