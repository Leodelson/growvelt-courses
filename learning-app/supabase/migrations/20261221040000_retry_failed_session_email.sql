-- One instructor-initiated retry on an unchanged save, only after a failed send.
-- Reuse the original event ID as the provider idempotency key.
alter table private.learning_session_notices add column retry_at timestamptz;
create or replace function private.reset_learning_notice_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.email_state := null;
  new.email_checked_at := null;
  new.retry_at := null;
  return new;
end $$;

create or replace function public.claim_learning_session_email(p_course bigint,p_owner uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  notice private.learning_session_notices%rowtype;
  payload jsonb;
begin
  update private.learning_session_notices n set claimed_at=clock_timestamp(),
      retry_at=case when n.claimed_at is not null then clock_timestamp() else null end,
      email_state=null,email_checked_at=null
    where n.course_id=p_course and (
      (n.claimed_at is null and n.created_at>now()-interval '2 minutes')
      or (n.email_state='send_failed' and n.retry_at is null and n.created_at>now()-interval '1 hour'
          and exists(select 1 from private.learning_live_sessions s where s.course_id=p_course
            and s.owner_id=p_owner and s.starts_at>now()))
    )
      and exists(select 1 from public.learning_courses c where c.id=p_course
        and c.instructor_id=p_owner and c.status='published')
    returning * into notice;
  if not found then return null; end if;
  select jsonb_build_object('event',notice.event_id,'title',min(r.title),'body',min(r.body),
      'recipients',jsonb_agg(r.email order by r.email)) into payload
    from (
      select distinct u.email,b.title,b.body from public.learning_notifications b
      join auth.users u on u.id=b.user_id
      join public.enrollments e on e.course_id=p_course and e.learner_id=u.id
      where b.source_key='live-session:' || p_course and b.created_at=notice.created_at
        and e.status in ('active','completed') and u.email_confirmed_at is not null
        and u.email is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<now())
      limit 76
    ) r having count(*) between 1 and 75;
  return payload;
end $$;
