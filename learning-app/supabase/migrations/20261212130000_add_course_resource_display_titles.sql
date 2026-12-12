begin;
set local lock_timeout = '3s';
set local statement_timeout = '20s';

alter table public.learning_course_resources
  add column display_title text;

alter table public.learning_course_resources
  add constraint learning_course_resources_display_title_check
  check (
    display_title is null
    or (
      char_length(display_title) between 1 and 120
      and display_title = btrim(display_title)
    )
  );

commit;

-- Inverse: drop the check constraint, then drop display_title.
