begin;

alter table public.learning_payment_notifications
  drop constraint learning_payment_notifications_notification_type_check,
  add constraint learning_payment_notifications_notification_type_check
    check (notification_type in (
      'payment_access_ready', 'payment_receipt', 'payment_attention', 'refund_requested',
      'refund_processed', 'refund_attention', 'access_revoked', 'operator_dispute',
      'operator_reconciliation'
    ));

commit;
