begin;

-- Payment processing RPCs already have their own privileges. The verified
-- webhook and receipt code also read these fields through the server Data API.
grant select (id, paystack_plan_code, payment_domain)
  on public.learning_subscription_plans to service_role;

grant select (id, plan_id, learner_id, paystack_subscription_code, payment_domain)
  on public.learning_subscriptions to service_role;
grant update (paystack_subscription_code)
  on public.learning_subscriptions to service_role;

grant select (id, subscription_id, payment_domain, provider_reference,
  provider_transaction_id, status, plan_name_snapshot, paid_through)
  on public.learning_subscription_invoices to service_role;

notify pgrst, 'reload schema';

commit;
