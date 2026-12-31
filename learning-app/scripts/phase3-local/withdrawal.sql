-- Sandbox model for small NGN withdrawals. Independent of live tables.
-- No live provider calls. Only the documented first fee tier is modeled.
create table pilot.withdrawal (
  id bigint generated always as identity primary key,
  earning bigint not null unique,
  gross_kobo bigint not null check (gross_kobo between 10000 and 500000),
  fee_kobo bigint not null check (fee_kobo=1000),
  net_kobo bigint generated always as (gross_kobo-fee_kobo) stored,
  check (net_kobo >= 5000),
  state text not null default 'requested'
    check (state in ('requested','approved','pending','paid','review')),
  provider_ref text unique
);

create function pilot.request_small(earning_id bigint, actor uuid) returns bigint
language sql as $$
  insert into pilot.withdrawal(earning,gross_kobo,fee_kobo)
    select e.id,e.amount_minor,1000 from pilot.earnings e
    where e.id=earning_id and e.instructor_id=actor and e.available
      and e.currency='NGN' and e.amount_minor between 10000 and 500000
      and pilot.destination_gate(e.instructor_id)='eligible'
    returning id;
$$;

-- Approval and provider submission must match the exact reserved quote.
create function pilot.advance(wid bigint, step text, gross bigint, net bigint, ref text)
returns bigint language sql as $$
  update pilot.withdrawal w set state=step,
    provider_ref=case when step='pending' then ref else provider_ref end
    from pilot.earnings e
    where w.id=wid and e.id=w.earning and w.gross_kobo=gross and w.net_kobo=net
      and w.gross_kobo=w.fee_kobo+net and e.amount_minor=gross and e.currency='NGN'
      and ((step='paid' and w.state='pending' and ref=w.provider_ref)
        or (e.available and pilot.destination_gate(e.instructor_id)='eligible'
          and ((step='approved' and w.state='requested' and ref is null)
            or (step='pending' and w.state='approved' and length(trim(ref))>0))))
    returning w.id;
$$;
revoke all on all functions in schema pilot from public;
