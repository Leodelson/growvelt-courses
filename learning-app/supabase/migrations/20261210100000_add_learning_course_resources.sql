begin;

create table public.learning_course_resources (
  id uuid primary key default gen_random_uuid(),
  course_id bigint not null references public.learning_courses(id) on delete cascade,
  instructor_id uuid not null references auth.users(id) on delete cascade,
  file_name text not null check (char_length(file_name) between 1 and 180),
  storage_path text not null unique,
  file_size bigint not null check (file_size between 1 and 26214400),
  created_at timestamptz not null default now(),
  constraint learning_course_resources_path_course_check
    check (storage_path like course_id::text || '/%')
);

create index learning_course_resources_course_recent_idx
  on public.learning_course_resources(course_id, created_at desc);

alter table public.learning_course_resources enable row level security;

create policy "Course members and instructors read course resources"
  on public.learning_course_resources for select to authenticated
  using (
    instructor_id = (select auth.uid())
    or exists (
      select 1 from public.enrollments enrollment
      where enrollment.course_id = learning_course_resources.course_id
        and enrollment.learner_id = (select auth.uid())
        and enrollment.status in ('active', 'completed')
    )
  );

create policy "Course instructors manage course resources"
  on public.learning_course_resources for all to authenticated
  using (
    instructor_id = (select auth.uid())
    and exists (
      select 1 from public.learning_courses course
      where course.id = learning_course_resources.course_id
        and course.instructor_id = (select auth.uid())
    )
  )
  with check (
    instructor_id = (select auth.uid())
    and exists (
      select 1 from public.learning_courses course
      where course.id = learning_course_resources.course_id
        and course.instructor_id = (select auth.uid())
    )
  );

grant select on public.learning_course_resources to authenticated;
grant all on public.learning_course_resources to service_role;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('learning-course-resources', 'learning-course-resources', false, 26214400, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = 26214400,
      allowed_mime_types = array['application/pdf'];

create or replace function public.can_manage_learning_course_resource_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select case
    when auth.uid() is null then false
    when p_name !~ '^([1-9][0-9]*)/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})[.]pdf$' then false
    else exists (
      select 1 from public.learning_courses course
      where course.id = split_part(p_name, '/', 1)::bigint
        and course.instructor_id = (select auth.uid())
        and split_part(p_name, '/', 2)::uuid = (select auth.uid())
    )
  end;
$function$;

revoke all on function public.can_manage_learning_course_resource_file(text) from public, anon;
grant execute on function public.can_manage_learning_course_resource_file(text) to authenticated;

create policy "Instructors read their course resource files"
  on storage.objects for select to authenticated
  using (bucket_id = 'learning-course-resources' and public.can_manage_learning_course_resource_file(name));

create policy "Instructors upload course resource files"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'learning-course-resources' and public.can_manage_learning_course_resource_file(name));

create policy "Instructors replace course resource files"
  on storage.objects for update to authenticated
  using (bucket_id = 'learning-course-resources' and public.can_manage_learning_course_resource_file(name))
  with check (bucket_id = 'learning-course-resources' and public.can_manage_learning_course_resource_file(name));

create policy "Instructors remove course resource files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'learning-course-resources' and public.can_manage_learning_course_resource_file(name));

commit;
