begin;

-- Correct the display name of the original live plan and its invoice label.
update public.learning_subscription_plans
set name = 'Practical Web Design Monthly'
where id = '2a69b88f-85d5-4cce-a912-0d4d35e0d83c'
  and payment_domain = 'live'
  and name = 'Practical Web Design Monthly — Draft Check';

update public.learning_subscription_invoices as invoice
set plan_name_snapshot = 'Practical Web Design Monthly'
from public.learning_subscriptions as subscription
where invoice.subscription_id = subscription.id
  and subscription.plan_id = '2a69b88f-85d5-4cce-a912-0d4d35e0d83c'
  and subscription.payment_domain = 'live'
  and invoice.payment_domain = 'live'
  and invoice.plan_name_snapshot = 'Practical Web Design Monthly — Draft Check';

commit;
