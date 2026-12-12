begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';

alter table public.learning_course_resources
  add column lesson_id bigint;

alter table public.learning_course_resources
  add constraint learning_course_resources_lesson_course_fkey
  foreign key (lesson_id, course_id)
  references public.lessons(id, course_id)
  on delete cascade;

create index learning_course_resources_lesson_recent_idx
  on public.learning_course_resources(course_id, lesson_id, created_at desc)
  where lesson_id is not null;

commit;
