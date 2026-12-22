-- Avoid recursively evaluating reply policies when checking the existing thread.
create function public.can_follow_up_learning_question(p_question_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.learning_course_questions q
    join public.learning_courses c on c.id=q.course_id
    where q.id=p_question_id and q.learner_id=auth.uid()
      and public.can_ask_learning_course_question(q.course_id)
      and exists (
        select 1 from public.learning_course_question_replies r
        where r.question_id=q.id and r.author_id=c.instructor_id
      )
  );
$$;
revoke all on function public.can_follow_up_learning_question(uuid) from public, anon;
grant execute on function public.can_follow_up_learning_question(uuid) to authenticated;

create policy "Enrolled learners follow up on their own answered questions"
  on public.learning_course_question_replies for insert to authenticated
  with check (author_id=(select auth.uid()) and public.can_follow_up_learning_question(question_id));
