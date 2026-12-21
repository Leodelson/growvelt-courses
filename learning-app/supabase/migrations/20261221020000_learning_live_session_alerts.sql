-- Keep only the current notice per course. Never store Meet credentials in alerts.
create table private.learning_session_notices (
  course_id bigint primary key references public.learning_courses(id) on delete cascade,
  event_id uuid not null,
  created_at timestamptz not null,
  claimed_at timestamptz
);
alter table private.learning_session_notices enable row level security;
revoke all on private.learning_session_notices from public, anon, authenticated;

create function private.notify_learning_session() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s private.learning_live_sessions%rowtype;
  course public.learning_courses%rowtype;
  label text;
  summary text;
  event uuid := gen_random_uuid();
  stamp timestamptz := clock_timestamp();
begin
  if tg_op = 'DELETE' then
    s := old;
    if old.starts_at + make_interval(mins=>old.minutes) <= now() then return null; end if;
    label := 'Live session cancelled';
  else
    s := new;
    label := 'Live session scheduled';
    if tg_op = 'UPDATE' then
      if new is not distinct from old then return null; end if;
      if old.starts_at + make_interval(mins=>old.minutes) > now() then
        label := case when old.starts_at <> new.starts_at then 'Live session rescheduled'
                      else 'Live session updated' end;
      end if;
    end if;
  end if;
  select * into course from public.learning_courses
    where id=s.course_id and instructor_id=s.owner_id and status='published';
  if not found then return null; end if;
  summary := left(course.title, 320) || ' · ' ||
    to_char(s.starts_at at time zone 'UTC','FMDD Mon YYYY, HH24:MI') || ' UTC · ' || s.minutes || ' min. ' ||
    case when tg_op='DELETE' then 'This session will no longer take place.'
         else 'Open the course for your local time and joining details.' end;

  insert into private.learning_session_notices(course_id,event_id,created_at)
    values(s.course_id,event,stamp)
    on conflict(course_id) do update set event_id=excluded.event_id,created_at=excluded.created_at,claimed_at=null;

  insert into public.learning_notifications(user_id,kind,title,body,href,source_key,created_at)
    select distinct e.learner_id,'course',label,summary,'/dashboard/course-qa?course=' || s.course_id,
      'live-session:' || s.course_id,stamp
    from public.enrollments e where e.course_id=s.course_id and e.learner_id<>s.owner_id
      and e.status in ('active','completed')
    on conflict(user_id,source_key) do update set title=excluded.title,body=excluded.body,
      href=excluded.href,created_at=excluded.created_at,read_at=null;
  return null;
end $$;
revoke all on function private.notify_learning_session() from public, anon, authenticated;
create trigger learning_live_session_changes after insert or update or delete
  on private.learning_live_sessions for each row execute function private.notify_learning_session();

-- Only the server can claim an event. Recheck membership and bound the batch.
create function public.claim_learning_session_email(p_course bigint,p_owner uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  notice private.learning_session_notices%rowtype;
  payload jsonb;
begin
  update private.learning_session_notices n set claimed_at=now()
    where n.course_id=p_course and n.claimed_at is null and n.created_at>now()-interval '2 minutes'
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
revoke all on function public.claim_learning_session_email(bigint,uuid) from public, anon, authenticated;
grant execute on function public.claim_learning_session_email(bigint,uuid) to service_role;
