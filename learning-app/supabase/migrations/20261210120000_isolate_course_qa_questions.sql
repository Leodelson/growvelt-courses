begin;

-- An enrolled learner can read only their own thread. The course instructor
-- can read every learner thread for courses they own.
create or replace function public.can_read_learning_course_question(
  p_course_id bigint,
  p_learner_id uuid
)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select (
    p_learner_id = (select auth.uid())
    and public.has_own_learning_course_access((select auth.uid()), p_course_id)
  ) or exists (
    select 1
    from public.learning_courses course
    where course.id = p_course_id
      and course.instructor_id = (select auth.uid())
  );
$function$;

revoke all on function public.can_read_learning_course_question(bigint, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.can_read_learning_course_question(bigint, uuid)
  to authenticated;

drop policy if exists "Enrolled learners and course instructors read questions"
  on public.learning_course_questions;
create policy "Learners read own questions and instructors read owned courses"
  on public.learning_course_questions for select to authenticated
  using (public.can_read_learning_course_question(course_id, learner_id));

drop policy if exists "Enrolled learners and course instructors read replies"
  on public.learning_course_question_replies;
create policy "Learners read replies to own questions and instructors read owned courses"
  on public.learning_course_question_replies for select to authenticated
  using (
    exists (
      select 1
      from public.learning_course_questions question
      where question.id = learning_course_question_replies.question_id
        and public.can_read_learning_course_question(question.course_id, question.learner_id)
    )
  );

commit;
