alter table public.lessons
  drop constraint lessons_video_provider_check,
  drop constraint lessons_video_reference_check,
  add constraint lessons_video_provider_check check (video_provider in ('youtube', 'bunny')),
  add constraint lessons_video_reference_check check (
    (video_provider is null and video_reference is null)
    or (video_provider = 'youtube' and video_reference ~ '^[A-Za-z0-9_-]{11}$')
    or (video_provider = 'bunny' and video_reference ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' and video_visibility = 'private')
  );

create unique index lessons_bunny_video_reference_key
  on public.lessons (video_reference) where video_provider = 'bunny';

create function public.save_processed_learning_lesson_video(
  p_instructor_id uuid, p_course_id bigint, p_module_id bigint, p_lesson_id bigint,
  p_title text, p_video_id uuid, p_duration_seconds integer, p_is_preview boolean
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved_id bigint;
  next_position integer;
begin
  if p_title is null or char_length(btrim(p_title)) not between 2 and 160
    or p_duration_seconds is null or p_duration_seconds not between 1 and 86400 then
    raise exception 'Invalid lesson details' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(p_course_id);
  perform 1 from public.learning_courses as course
  join public.course_modules as module on module.course_id = course.id and module.id = p_module_id
  join public.instructor_profiles as instructor on instructor.user_id = course.instructor_id
  join public.learning_lesson_video_uploads as upload on upload.course_id = course.id
    and upload.instructor_id = instructor.user_id and upload.video_id = p_video_id
  where course.id = p_course_id and course.instructor_id = p_instructor_id
    and course.status = 'draft' and instructor.approval_status = 'approved'
  for update of course;
  if not found then raise exception 'Draft course or video unavailable' using errcode = '42501'; end if;

  if p_lesson_id is null then
    select lesson.id into saved_id from public.lessons as lesson
    where lesson.course_id = p_course_id and lesson.module_id = p_module_id
      and lesson.video_provider = 'bunny' and lesson.video_reference = p_video_id::text;
    if found then return saved_id; end if;

    select coalesce(max(position), 0) + 1 into next_position from public.lessons
    where course_id = p_course_id and module_id = p_module_id;
    insert into public.lessons (course_id, module_id, title, lesson_type, video_provider,
      video_reference, video_visibility, duration_seconds, is_preview, position)
    values (p_course_id, p_module_id, btrim(p_title), 'video', 'bunny',
      p_video_id::text, 'private', p_duration_seconds, coalesce(p_is_preview, false), next_position)
    returning id into saved_id;
  else
    update public.lessons set title = btrim(p_title), video_provider = 'bunny',
      video_reference = p_video_id::text, video_visibility = 'private', video_url = null,
      duration_seconds = p_duration_seconds, duration_minutes = null, content = null,
      is_preview = coalesce(p_is_preview, false), updated_at = now()
    where id = p_lesson_id and course_id = p_course_id and module_id = p_module_id and lesson_type = 'video'
    returning id into saved_id;
    if not found then raise exception 'Video lesson unavailable' using errcode = 'P0002'; end if;
  end if;
  return saved_id;
end;
$$;

revoke all on function public.save_processed_learning_lesson_video(uuid, bigint, bigint, bigint, text, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.save_processed_learning_lesson_video(uuid, bigint, bigint, bigint, text, uuid, integer, boolean) to service_role;
