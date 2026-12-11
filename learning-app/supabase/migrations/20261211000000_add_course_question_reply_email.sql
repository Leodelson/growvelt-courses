begin;

alter table public.learning_instructor_notifications
  add column learner_user_id uuid references public.profiles(id) on delete set null;

alter table public.learning_instructor_notifications
  drop constraint learning_instructor_notifications_notification_type_check,
  add constraint learning_instructor_notifications_notification_type_check
    check (notification_type in (
      'organization_invitation',
      'organization_invitation_accepted',
      'instructor_application_approved',
      'course_published',
      'course_question',
      'course_question_reply'
    ));

commit;
