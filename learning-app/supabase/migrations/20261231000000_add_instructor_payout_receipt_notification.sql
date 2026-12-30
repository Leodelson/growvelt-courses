-- Persist the receipt email only after Paystack confirms a Live payout.
-- No provider or payment behavior is changed by this constraint extension.
begin;

alter table public.learning_instructor_notifications
  drop constraint learning_instructor_notifications_notification_type_check,
  add constraint learning_instructor_notifications_notification_type_check
    check (notification_type in (
      'organization_invitation',
      'organization_invitation_accepted',
      'instructor_application_approved',
      'course_published',
      'course_question',
      'course_question_reply',
      'instructor_payout_receipt'
    ));

commit;
