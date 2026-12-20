-- One upcoming or active session per published course. No video or attendee data.
create table private.learning_live_sessions (
  course_id bigint primary key references public.learning_courses(id) on delete cascade,
  owner_id uuid not null,
  starts_at timestamptz not null,
  minutes integer not null check (minutes in (15,30,45,60)),
  meet_code text not null check (meet_code ~ '^[a-z]{3}-[a-z]{4}-[a-z]{3}$')
);
alter table private.learning_live_sessions enable row level security;
revoke all on private.learning_live_sessions from public, anon, authenticated;

create function public.learning_live_session(p_course_id bigint, p_action text default 'read',
  p_start timestamptz default null, p_minutes integer default null, p_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  instructor uuid;
  session_row private.learning_live_sessions%rowtype;
  ends_at timestamptz;
begin
  select c.instructor_id into instructor from public.learning_courses c
    where c.id = p_course_id and c.status = 'published';
  if uid is null or instructor is null or p_action is null or p_action not in ('read','save','cancel') then
    raise insufficient_privilege;
  end if;
  if p_action <> 'read' then
    if instructor <> uid or not coalesce(public.is_approved_growvelt_instructor(),false) then
      raise insufficient_privilege;
    end if;
    if p_action = 'cancel' then
      delete from private.learning_live_sessions where course_id=p_course_id and owner_id=uid;
      return null;
    end if;
    if p_start is null or p_start <= now() or not isfinite(p_start) then
      raise invalid_parameter_value;
    end if;
    insert into private.learning_live_sessions(course_id,owner_id,starts_at,minutes,meet_code)
    values(p_course_id,uid,p_start,p_minutes,p_code)
    on conflict(course_id) do update set owner_id=excluded.owner_id,starts_at=excluded.starts_at,
      minutes=excluded.minutes,meet_code=excluded.meet_code;
  elsif instructor <> uid and not exists (
    select 1 from public.enrollments e where e.course_id=p_course_id
      and e.learner_id=uid and e.status in ('active','completed')
  ) then
    raise insufficient_privilege;
  end if;
  select * into session_row from private.learning_live_sessions
    where course_id=p_course_id and owner_id=instructor;
  if not found then return null; end if;
  ends_at := session_row.starts_at + make_interval(mins => session_row.minutes);
  if ends_at <= now() then return null; end if;
  return jsonb_build_object('start',session_row.starts_at,'minutes',session_row.minutes,
    'code',case when instructor=uid or now() >= session_row.starts_at - interval '10 minutes'
      then session_row.meet_code end);
end;
$$;
revoke all on function public.learning_live_session(bigint,text,timestamptz,integer,text) from public, anon;
grant execute on function public.learning_live_session(bigint,text,timestamptz,integer,text) to authenticated;
notify pgrst, 'reload schema';
