create or replace function public.submit_learning_course_for_review(
  p_course_id bigint,
  p_declaration_version text,
  p_rights_basis text
)
returns table(course_id bigint, submission_status text, submitted_at timestamptz)
language plpgsql security definer set search_path to '' as $function$
declare
  course_key bigint;
  submitted_time timestamptz;
  normalized_version text := btrim(p_declaration_version);
  normalized_basis text := lower(btrim(p_rights_basis));
  course_is_free boolean;
  course_price numeric;
  course_currency text;
  course_limited_free boolean;
  course_test_mode_only boolean;
  course_organization_id bigint;
begin
  if auth.uid() is null or not public.is_approved_growvelt_instructor() then
    raise exception 'Approved Instructor capability required' using errcode = '42501';
  end if;
  if normalized_version is distinct from '2026-08-v1'
    or normalized_basis is null
    or normalized_basis not in ('original', 'licensed', 'authorized') then
    raise exception 'A current course-rights declaration is required' using errcode = '22023';
  end if;

  select course.id into course_key
  from public.learning_courses course
  where course.id = p_course_id and course.instructor_id = auth.uid() and course.status = 'draft';
  if course_key is null then raise exception 'Draft course not found or is no longer editable' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(course_key);

  select course.id, course.is_free, course.price_amount, course.price_currency,
         course.is_limited_time_free, course.company_test_mode_only, course.organization_id
    into course_key, course_is_free, course_price, course_currency,
         course_limited_free, course_test_mode_only, course_organization_id
  from public.learning_courses course
  where course.id = course_key and course.instructor_id = auth.uid() and course.status = 'draft'
  for update;
  if course_key is null then raise exception 'Draft course not found or is no longer editable' using errcode = 'P0002'; end if;

  if not exists (
    select 1 from public.learning_courses course
    where course.id = course_key
      and char_length(btrim(course.title)) between 3 and 160
      and char_length(btrim(course.summary)) between 10 and 320
      and char_length(btrim(course.description)) between 40 and 10000
      and course.category in ('Data Analytics', 'Business', 'Data Science', 'Business Intelligence', 'Programming', 'Web Development', 'Cybersecurity', 'Digital Marketing', 'Creative Skills', 'Digital Skills', 'Productivity')
      and course.level in ('Beginner', 'Intermediate', 'Beginner to intermediate', 'Beginner to job-ready')
  ) then raise exception 'Complete the required course metadata before submitting' using errcode = '22023'; end if;

  if course_is_free is true then
    if coalesce(course_price, 0) <> 0 or coalesce(course_currency, 'NGN') <> 'NGN' or coalesce(course_limited_free, false)
      or course_test_mode_only then
      raise exception 'Free courses must have zero NGN price and cannot use the company test-mode setting' using errcode = '22023';
    end if;
  elsif course_is_free is false then
    if course_organization_id is not null then
      raise exception 'Paid courses must be personal instructor courses' using errcode = '22023';
    end if;
    if course_price is null or course_price <= 0 or course_price > 10000000
      or coalesce(course_currency, '') <> 'NGN' or coalesce(course_limited_free, false)
      or public.is_paystack_test_fixture_course(course_key) then
      raise exception 'Paid courses must use a valid NGN price and cannot be limited-time-free or payment fixtures' using errcode = '22023';
    end if;
  else
    raise exception 'Course access settings are incomplete' using errcode = '22023';
  end if;

  if not exists (select 1 from public.course_modules module where module.course_id = course_key)
    or not exists (select 1 from public.lessons lesson where lesson.course_id = course_key) then
    raise exception 'Add at least one module and one lesson before submitting' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.course_modules module
    where module.course_id = course_key and (module.title is null or char_length(btrim(module.title)) not between 2 and 160)
  ) then raise exception 'Complete every module title before submitting' using errcode = '22023'; end if;
  if exists (
    select 1
    from public.lessons lesson
    left join public.course_modules module on module.id = lesson.module_id and module.course_id = lesson.course_id
    where lesson.course_id = course_key and (
      module.id is null
      or char_length(btrim(lesson.title)) not between 2 and 160
      or lesson.lesson_type not in ('video', 'text', 'quiz')
      or (lesson.lesson_type = 'video' and (
        lesson.content is not null or not coalesce((
          (lesson.video_provider = 'youtube'
            and lesson.video_reference ~ '^[A-Za-z0-9_-]{11}
        or lesson.duration_seconds is null
        or lesson.duration_seconds not between 1 and 86400
        or lesson.video_url is not null or lesson.duration_minutes is not null
      ))
      or (lesson.lesson_type = 'text' and (
        lesson.content is null or char_length(btrim(lesson.content)) not between 1 and 20000
        or lesson.video_provider is not null or lesson.video_reference is not null
        or lesson.video_visibility is not null or lesson.duration_seconds is not null
        or lesson.video_url is not null or lesson.duration_minutes is not null
      ))
    )
  ) then raise exception 'Complete every lesson with valid text, video, or quiz details before submitting' using errcode = '22023'; end if;

  insert into public.course_rights_declarations(course_id, instructor_id, declaration_version, rights_basis)
  values (course_key, auth.uid(), normalized_version, normalized_basis);
  update public.learning_courses course
  set status = 'pending_review', submitted_at = now(), reviewed_at = null, reviewed_by = null, review_note = null, updated_at = now()
  where course.id = course_key and course.instructor_id = auth.uid() and course.status = 'draft'
  returning course.submitted_at into submitted_time;
  if not found then raise exception 'Draft course not found or is no longer editable' using errcode = 'P0002'; end if;
  return query select course_key, 'pending_review'::text, submitted_time;
end;
$function$;
            and lesson.video_visibility in ('public', 'unlisted'))
          or (lesson.video_provider = 'bunny'
            and lesson.video_visibility = 'private'
            and exists (
              select 1 from public.learning_lesson_video_uploads as upload
              where upload.course_id = course_key and upload.instructor_id = auth.uid()
                and upload.video_id::text = lesson.video_reference
            ))
        ), false)
        or lesson.duration_seconds not between 1 and 86400
        or lesson.video_url is not null or lesson.duration_minutes is not null
      ))
      or (lesson.lesson_type = 'text' and (
        lesson.content is null or char_length(btrim(lesson.content)) not between 1 and 20000
        or lesson.video_provider is not null or lesson.video_reference is not null
        or lesson.video_visibility is not null or lesson.duration_seconds is not null
        or lesson.video_url is not null or lesson.duration_minutes is not null
      ))
    )
  ) then raise exception 'Complete every lesson with valid text, YouTube video, or quiz details before submitting' using errcode = '22023'; end if;

  insert into public.course_rights_declarations(course_id, instructor_id, declaration_version, rights_basis)
  values (course_key, auth.uid(), normalized_version, normalized_basis);
  update public.learning_courses course
  set status = 'pending_review', submitted_at = now(), reviewed_at = null, reviewed_by = null, review_note = null, updated_at = now()
  where course.id = course_key and course.instructor_id = auth.uid() and course.status = 'draft'
  returning course.submitted_at into submitted_time;
  if not found then raise exception 'Draft course not found or is no longer editable' using errcode = 'P0002'; end if;
  return query select course_key, 'pending_review'::text, submitted_time;
end;
$function$;
