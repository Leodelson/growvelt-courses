-- Isolated accounting simulator. Only server-side test fixtures may record events.
create table public.learning_test_usd_events (
  event_id text primary key check (length(trim(event_id)) between 1 and 160),
  reference text not null references public.learning_test_usd_captures(reference),
  kind text not null check (kind in ('settlement','refund','dispute_open','dispute_won','chargeback')),
  amount_cents bigint not null check (amount_cents>=0),
  fee_cents bigint not null check (fee_cents>=0),
  recorded_at timestamptz not null default clock_timestamp(),
  unique(reference,kind)
);
alter table public.learning_test_usd_events enable row level security;
revoke all on public.learning_test_usd_events from public,anon,authenticated,service_role;

create function public.record_learning_test_usd_event(p_id text,p_reference text,p_kind text,
  p_currency text,p_amount bigint,p_fee bigint default 0)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  gross bigint;
  existing public.learning_test_usd_events;
  disputed boolean;
  reversed boolean;
begin
  if p_currency is distinct from 'USD' then raise exception 'Wrong settlement currency'; end if;
  select platform_cents+instructor_cents into strict gross from public.learning_test_usd_captures
    where reference=p_reference for update;
  select * into existing from public.learning_test_usd_events where event_id=p_id;
  if found then
    if row(existing.reference,existing.kind,existing.amount_cents,existing.fee_cents)
      is distinct from row(p_reference,p_kind,p_amount,p_fee) then raise exception 'Conflicting event'; end if;
    return false;
  end if;
  if p_kind='settlement' then
    if p_fee>gross or p_amount>gross then raise exception 'Invalid settlement'; end if;
  else
    if p_amount is distinct from gross or p_fee is distinct from 0 then raise exception 'Full amount required'; end if;
    select coalesce(bool_or(kind='dispute_open'),false) and not coalesce(bool_or(kind='dispute_won'),false),
      coalesce(bool_or(kind in ('refund','chargeback')),false) into disputed,reversed
      from public.learning_test_usd_events where reference=p_reference;
    if reversed or disputed is distinct from (p_kind in ('dispute_won','chargeback')) then
      raise exception 'Invalid reversal or dispute transition';
    end if;
  end if;
  insert into public.learning_test_usd_events(event_id,reference,kind,amount_cents,fee_cents)
    values(p_id,p_reference,p_kind,p_amount,p_fee);
  return true;
end;
$$;
revoke all on function public.record_learning_test_usd_event(text,text,text,text,bigint,bigint) from public,anon,authenticated;
grant execute on function public.record_learning_test_usd_event(text,text,text,text,bigint,bigint) to service_role;

create view public.learning_test_usd_reconciliation with (security_invoker=true) as
with totals as (
  select c.reference,c.platform_cents,c.instructor_cents,c.held_until,
    max(e.amount_cents) filter(where kind='settlement') as settled_cents,
    max(e.fee_cents) filter(where kind='settlement') as fee_cents,
    coalesce(bool_or(kind in ('refund','chargeback')),false) as reversed,
    coalesce(bool_or(kind='dispute_open'),false) and not coalesce(bool_or(kind='dispute_won'),false) as disputed
  from public.learning_test_usd_captures c left join public.learning_test_usd_events e using(reference)
  group by c.reference
)
select reference,'USD'::text as currency,held_until,settled_cents,fee_cents,
  settled_cents+fee_cents-platform_cents-instructor_cents as difference_cents,
  case when reversed then 0 else instructor_cents end as instructor_cents,
  case when reversed then 0 else platform_cents end as platform_cents,
  case when reversed then 'reversed' when disputed then 'disputed'
    when settled_cents is null then 'unsettled'
    when settled_cents+fee_cents<>platform_cents+instructor_cents then 'review'
    when held_until>now() then 'held' else 'available' end as status
from totals;
revoke all on public.learning_test_usd_reconciliation from public,anon,authenticated;
grant select on public.learning_test_usd_events, public.learning_test_usd_reconciliation to service_role;
