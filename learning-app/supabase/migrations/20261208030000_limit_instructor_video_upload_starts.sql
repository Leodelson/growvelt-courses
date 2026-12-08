create table public.learning_video_upload_daily_limits (
  upload_day date primary key,
  started_count integer not null check (started_count > 0)
);

alter table public.learning_video_upload_daily_limits enable row level security;
revoke all on public.learning_video_upload_daily_limits from public, anon, authenticated;

create function public.reserve_learning_video_upload_start()
returns boolean
language sql
security definer
set search_path = ''
as $$
  with reservation as (
    insert into public.learning_video_upload_daily_limits as daily (upload_day, started_count)
    values ((now() at time zone 'UTC')::date, 1)
    on conflict (upload_day) do update
      set started_count = daily.started_count + 1
      where daily.started_count < 5
    returning 1
  )
  select exists (select 1 from reservation);
$$;

revoke all on function public.reserve_learning_video_upload_start() from public, anon, authenticated;
grant execute on function public.reserve_learning_video_upload_start() to service_role;

create table public.learning_lesson_video_uploads (
  video_id uuid primary key,
  library_id bigint not null check (library_id > 0),
  -- Retain the provider record for cleanup after a draft is deleted.
  course_id bigint not null check (course_id > 0),
  instructor_id uuid not null,
  created_at timestamptz not null default now()
);

alter table public.learning_lesson_video_uploads enable row level security;
revoke all on public.learning_lesson_video_uploads from public, anon, authenticated;
grant select, insert on public.learning_lesson_video_uploads to service_role;
