-- Some databases recorded 20261202000000 with only the domain checks.
-- Complete its domain isolation while preserving existing Test Mode attempts.
begin;

set local lock_timeout = '5s';

alter table public.learning_subscription_checkout_attempts
  add column if not exists payment_domain text not null default 'test'
  check (payment_domain in ('test', 'live'));

do $migration$
declare
  item record;
begin
  for item in
    select * from (values
      ('learning_subscription_plans', 'learning_subscription_plans_id_domain_key',
        'unique (id, payment_domain)'),
      ('learning_subscriptions', 'learning_subscriptions_id_domain_key',
        'unique (id, payment_domain)'),
      ('learning_subscriptions', 'learning_subscriptions_plan_domain_fkey',
        'foreign key (plan_id, payment_domain) references public.learning_subscription_plans(id, payment_domain) on delete restrict'),
      ('learning_subscription_invoices', 'learning_subscription_invoices_id_subscription_domain_key',
        'unique (id, subscription_id, payment_domain)'),
      ('learning_subscription_invoices', 'learning_subscription_invoices_subscription_domain_fkey',
        'foreign key (subscription_id, payment_domain) references public.learning_subscriptions(id, payment_domain) on delete restrict'),
      ('learning_subscription_provider_events', 'learning_subscription_provider_events_domain_event_key',
        'unique (payment_domain, provider_event_id)'),
      ('learning_subscription_provider_events', 'learning_subscription_provider_events_subscription_domain_fkey',
        'foreign key (subscription_id, payment_domain) references public.learning_subscriptions(id, payment_domain) on delete restrict'),
      ('learning_subscription_provider_events', 'learning_subscription_provider_events_invoice_domain_fkey',
        'foreign key (invoice_id, subscription_id, payment_domain) references public.learning_subscription_invoices(id, subscription_id, payment_domain) on delete restrict'),
      ('learning_subscription_checkout_attempts', 'learning_subscription_checkout_attempt_plan_domain_fkey',
        'foreign key (plan_id, payment_domain) references public.learning_subscription_plans(id, payment_domain) on delete restrict'),
      ('learning_subscription_checkout_attempts', 'learning_subscription_checkout_attempt_subscription_domain_fkey',
        'foreign key (subscription_id, payment_domain) references public.learning_subscriptions(id, payment_domain) on delete restrict'),
      ('learning_subscription_checkout_attempts', 'learning_subscription_checkout_attempt_invoice_domain_fkey',
        'foreign key (invoice_id, subscription_id, payment_domain) references public.learning_subscription_invoices(id, subscription_id, payment_domain) on delete restrict')
    ) as constraints(table_name, constraint_name, definition)
  loop
    if not exists (
      select 1 from pg_catalog.pg_constraint
      where conrelid = format('public.%I', item.table_name)::regclass
        and conname = item.constraint_name::name
    ) then
      execute format('alter table public.%I add constraint %I %s',
        item.table_name, item.constraint_name, item.definition);
    end if;
  end loop;
end;
$migration$;

alter table public.learning_subscription_provider_events
  drop constraint if exists learning_subscription_provider_events_provider_event_id_key;

create unique index if not exists learning_subscription_plans_paystack_code_domain_key
  on public.learning_subscription_plans(payment_domain, paystack_plan_code)
  where paystack_plan_code is not null;
create unique index if not exists learning_subscriptions_paystack_code_domain_key
  on public.learning_subscriptions(payment_domain, paystack_subscription_code)
  where paystack_subscription_code is not null;
create unique index if not exists learning_subscription_invoices_transaction_domain_key
  on public.learning_subscription_invoices(payment_domain, provider_transaction_id)
  where provider_transaction_id is not null;
create unique index if not exists learning_subscription_invoices_provider_invoice_domain_key
  on public.learning_subscription_invoices(payment_domain, provider_invoice_code)
  where provider_invoice_code is not null;
create unique index if not exists learning_subscription_invoices_provider_reference_domain_key
  on public.learning_subscription_invoices(payment_domain, provider_transaction_reference)
  where provider_transaction_reference is not null;

drop index if exists public.learning_subscription_plans_paystack_code_key;
drop index if exists public.learning_subscriptions_paystack_code_key;
drop index if exists public.learning_subscription_invoices_transaction_key;
drop index if exists public.learning_subscription_invoices_provider_invoice_code_key;
drop index if exists public.learning_subscription_invoices_provider_transaction_reference_k;

create index if not exists learning_subscription_checkout_attempt_domain_state_idx
  on public.learning_subscription_checkout_attempts(payment_domain, state, updated_at desc);

comment on column public.learning_subscription_checkout_attempts.payment_domain is
  'Provider domain reserved by this idempotent attempt. Existing rows default to Test Mode.';

commit;
