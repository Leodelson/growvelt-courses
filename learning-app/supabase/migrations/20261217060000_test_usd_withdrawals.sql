-- Sandbox only. Destinations are synthetic identifiers, never bank details.
create table public.learning_test_usd_destinations (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null,
  country text not null check(country ~ '^[A-Z]{2}$'),
  currency text not null check(currency='USD'),
  verified boolean not null default false,
  route_enabled boolean not null default false
);
create table public.learning_test_usd_withdrawals (
  id uuid primary key,
  reference text not null references public.learning_test_usd_captures(reference),
  destination uuid not null references public.learning_test_usd_destinations(id),
  instructor_id uuid not null,
  country text not null,
  cents bigint not null check(cents>0),
  status text not null check(status in ('reserved','approved','processing','paid','failed','cancelled')),
  transfer_key uuid unique,
  updated_at timestamptz not null default clock_timestamp()
);
create unique index learning_test_usd_one_reservation on public.learning_test_usd_withdrawals(reference)
  where status not in ('failed','cancelled');
alter table public.learning_test_usd_destinations enable row level security;
alter table public.learning_test_usd_withdrawals enable row level security;
revoke all on public.learning_test_usd_destinations,public.learning_test_usd_withdrawals from public,anon,authenticated,service_role;
grant select on public.learning_test_usd_destinations,public.learning_test_usd_withdrawals to service_role;

-- One whole earning per test request. Approval and transfer use separate transitions.
create function public.step_learning_test_usd_withdrawal(p_id uuid,p_reference text,p_instructor uuid,
  p_destination uuid,p_currency text,p_cents bigint,p_status text,p_transfer uuid default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  prior public.learning_test_usd_withdrawals;
  dest public.learning_test_usd_destinations;
  eligible bigint;
begin
  if p_currency is distinct from 'USD' or p_status is null then raise exception 'Invalid test payout'; end if;
  perform 1 from public.learning_test_usd_captures where reference=p_reference for update;
  if not found then raise exception 'Missing capture'; end if;
  select * into prior from public.learning_test_usd_withdrawals where id=p_id for update;
  if found then
    if row(prior.reference,prior.instructor_id,prior.destination,prior.cents)
      is distinct from row(p_reference,p_instructor,p_destination,p_cents)
      or (prior.transfer_key is not null and prior.transfer_key is distinct from p_transfer)
      then raise exception 'Conflicting withdrawal'; end if;
    if prior.status=p_status and prior.transfer_key is not distinct from p_transfer then return false; end if;
    if not ((prior.status='reserved' and p_status in ('approved','cancelled'))
      or (prior.status='approved' and p_status in ('processing','cancelled'))
      or (prior.status='processing' and p_status in ('paid','failed'))) then
      raise exception 'Invalid withdrawal transition';
    end if;
  elsif p_status<>'reserved' then raise exception 'Reservation required';
  end if;
  if (p_status in ('processing','paid','failed')) <> (p_transfer is not null) then
    raise exception 'Invalid transfer key';
  end if;
  -- Recheck before dispatch. Once dispatched the provider result remains authoritative.
  if p_status in ('reserved','approved','processing') then
    select * into dest from public.learning_test_usd_destinations where id=p_destination
      and instructor_id=p_instructor and verified and route_enabled and currency=p_currency for share;
    if not found or (prior.id is not null and prior.country<>dest.country) then
      raise exception 'Unavailable destination';
    end if;
    select r.instructor_cents into eligible from public.learning_test_usd_reconciliation r
      join public.learning_test_usd_orders o using(reference)
      where r.reference=p_reference and o.instructor_id=p_instructor and r.status='available'
        and r.currency=p_currency and r.difference_cents=0;
    if not found or eligible is distinct from p_cents or eligible<=0 then raise exception 'Ineligible earnings'; end if;
  end if;
  if prior.id is null then
    insert into public.learning_test_usd_withdrawals(id,reference,destination,instructor_id,country,cents,status)
      values(p_id,p_reference,p_destination,p_instructor,dest.country,p_cents,p_status);
  else
    update public.learning_test_usd_withdrawals set status=p_status,transfer_key=p_transfer,updated_at=clock_timestamp()
      where id=p_id;
  end if;
  return true;
end;
$$;
revoke all on function public.step_learning_test_usd_withdrawal(uuid,text,uuid,uuid,text,bigint,text,uuid) from public,anon,authenticated;
grant execute on function public.step_learning_test_usd_withdrawal(uuid,text,uuid,uuid,text,bigint,text,uuid) to service_role;

create view public.learning_test_usd_withdrawal_review with (security_invoker=true) as
select w.id,w.reference,w.instructor_id,w.status,w.cents,w.transfer_key,r.currency,
  case when w.status='paid' and r.status='reversed' then w.cents else 0 end as recoverable_cents,
  case when w.status in ('cancelled','failed') then false
    else r.status in ('disputed','reversed','review') end as requires_review
from public.learning_test_usd_withdrawals w
join public.learning_test_usd_reconciliation r using(reference);
revoke all on public.learning_test_usd_withdrawal_review from public,anon,authenticated;
grant select on public.learning_test_usd_withdrawal_review to service_role;
