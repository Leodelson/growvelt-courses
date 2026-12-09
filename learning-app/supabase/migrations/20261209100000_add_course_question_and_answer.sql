begin;

create table public.learning_course_questions (
  id uuid primary key default gen_random_uuid(),
  course_id bigint not null references public.learning_courses(id) on delete cascade,
  learner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 5 and 160),
  body text not null check (char_length(body) between 20 and 5000),
  created_at timestamptz not null default now()
);

create index learning_course_questions_course_recent_idx
  on public.learning_course_questions(course_id, created_at desc);

create table public.learning_course_question_replies (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.learning_course_questions(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 2 and 5000),
  created_at timestamptz not null default now()
);

create index learning_course_question_replies_question_recent_idx
  on public.learning_course_question_replies(question_id, created_at);

-- The existing course-access helper is intentionally not executable by client
-- roles. These narrow helpers bind access to auth.uid() before the RLS policy
-- calls it, so clients cannot ask whether another learner has access.
create or replace function public.can_access_learning_course_qa(p_course_id bigint)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select public.has_own_learning_course_access((select auth.uid()), p_course_id)
    or exists (
      select 1 from public.learning_courses course
      where course.id = p_course_id
        and course.instructor_id = (select auth.uid())
    );
$function$;

create or replace function public.can_ask_learning_course_question(p_course_id bigint)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select public.has_own_learning_course_access((select auth.uid()), p_course_id)
    and not exists (
      select 1 from public.learning_courses course
      where course.id = p_course_id
        and course.instructor_id = (select auth.uid())
    );
$function$;

create or replace function public.can_answer_learning_course_question(p_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.learning_course_questions question
    join public.learning_courses course on course.id = question.course_id
    where question.id = p_question_id
      and course.instructor_id = (select auth.uid())
  );
$function$;

revoke all on function public.can_access_learning_course_qa(bigint),
  public.can_ask_learning_course_question(bigint),
  public.can_answer_learning_course_question(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_access_learning_course_qa(bigint),
  public.can_ask_learning_course_question(bigint),
  public.can_answer_learning_course_question(uuid) to authenticated;

alter table public.learning_course_questions enable row level security;
alter table public.learning_course_question_replies enable row level security;

create policy "Enrolled learners and course instructors read questions"
  on public.learning_course_questions for select to authenticated
  using (
    public.can_access_learning_course_qa(course_id)
  );

create policy "Enrolled learners ask course questions"
  on public.learning_course_questions for insert to authenticated
  with check (
    learner_id = (select auth.uid())
    and public.can_ask_learning_course_question(course_id)
  );

create policy "Enrolled learners and course instructors read replies"
  on public.learning_course_question_replies for select to authenticated
  using (
    exists (
      select 1 from public.learning_course_questions question
      where question.id = learning_course_question_replies.question_id
        and public.can_access_learning_course_qa(question.course_id)
    )
  );

create policy "Course instructors answer questions"
  on public.learning_course_question_replies for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.can_answer_learning_course_question(question_id)
  );

grant select, insert on public.learning_course_questions to authenticated;
grant select, insert on public.learning_course_question_replies to authenticated;
grant all on public.learning_course_questions to service_role;
grant all on public.learning_course_question_replies to service_role;

commit;
