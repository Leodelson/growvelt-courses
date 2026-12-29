-- NGN-only withdrawal fee snapshot. Existing requests and historical batches keep
-- fee zero. New requests reserve gross earnings and send gross minus the exact,
-- combined transfer fee and applicable stamp duty. No provider setting is changed here.
begin;
set local lock_timeout = '5s';

create function public.learning_ngn_transfer_fee_v1(gross bigint)
returns bigint language sql immutable strict set search_path='' as $$
  select case
    -- Paystack charges by the amount sent to the recipient. Some gross totals
    -- cannot pay a whole tier fee and still land inside that same fee tier.
    when gross between 10000 and 501000 then 1000
    when gross between 502600 and 1002499 then 2500
    when gross between 1007500 and 5007500 then 7500
    when gross > 5010000 then 10000
  end::bigint
$$;
revoke all on function public.learning_ngn_transfer_fee_v1(bigint) from public,anon,authenticated;

do $$
declare found_constraint text;
begin
  select c.conname into found_constraint from pg_constraint c
    where c.conrelid='public.learning_instructor_payout_requests'::regclass
      and c.contype='c' and pg_get_constraintdef(c.oid) like '%requested_amount_minor >= 100000%';
  if found_constraint is null then raise exception 'Withdrawal minimum constraint not found'; end if;
  execute format('alter table public.learning_instructor_payout_requests drop constraint %I',found_constraint);
end $$;
alter table public.learning_instructor_payout_requests
  add column transfer_fee_minor bigint not null default 0 check (transfer_fee_minor in (0,1000,2500,7500,10000)),
  add column stamp_duty_minor bigint generated always as (case when transfer_fee_minor>=7500 then 5000 else 0 end) stored,
  add constraint learning_instructor_payout_requests_minimum_check check (requested_amount_minor>=10000);
alter table public.learning_instructor_payout_batches
  drop constraint learning_instructor_payout_batches_amount_minor_check,
  add column transfer_fee_minor bigint not null default 0 check (transfer_fee_minor in (0,1000,2500,7500,10000)),
  add column stamp_duty_minor bigint generated always as (case when transfer_fee_minor>=7500 then 5000 else 0 end) stored,
  add constraint learning_instructor_payout_batches_minimum_check check (amount_minor>=10000);
alter table public.learning_instructor_payout_batch_attempts
  drop constraint learning_instructor_payout_batch_attempts_amount_minor_check,
  add constraint learning_instructor_payout_batch_attempts_minimum_check check (amount_minor>=9000);

create function pg_temp.patch_payout(fn regproc, needle text, replacement text, occurrences integer default 1)
returns void language plpgsql as $$
declare src text := pg_get_functiondef(fn);
begin
  src:=replace(src,chr(13),'');
  needle:=replace(needle,chr(13),'');
  if position(needle in src)=0 then raise exception 'Unexpected payout definition in %',fn; end if;
  if length(src)-length(replace(src,needle,'')) <> length(needle)*occurrences then
    raise exception 'Ambiguous payout logic in %',fn;
  end if;
  execute replace(src,needle,replacement);
end $$;

-- Rebuild the read-only eligibility projection and the withdrawal snapshot from
-- the same amount-specific function. Refuse fee-tier gaps rather than overcharge.
select pg_temp.patch_payout('public.list_learning_instructor_live_payout_batch_eligibility',
  't.eligible_amount_minor >= 100000','t.eligible_amount_minor >= 10000');
select pg_temp.patch_payout('public.list_learning_instructor_live_payout_batch_candidates',
  'sum(e.gross_amount_minor)>=100000','sum(e.gross_amount_minor)>=10000');
select pg_temp.patch_payout('public.approve_learning_instructor_live_payout_batch',
  'p_confirmed_amount_minor < 100000','p_confirmed_amount_minor < 10000');
select pg_temp.patch_payout('public.approve_learning_instructor_live_payout_batch',
  'amount_minor,currency,assembled_by','amount_minor,transfer_fee_minor,currency,assembled_by');
select pg_temp.patch_payout('public.approve_learning_instructor_live_payout_batch',
  'p_payout_profile_id,actual_amount,''NGN'',p_operator_id',
  'p_payout_profile_id,actual_amount,public.learning_ngn_transfer_fee_v1(actual_amount),''NGN'',p_operator_id');
select pg_temp.patch_payout('public.attach_learning_instructor_payout_request_to_batch',
  'or new.amount_minor>request_row.requested_amount_minor then',
  'or new.amount_minor<>request_row.requested_amount_minor then');
select pg_temp.patch_payout('public.attach_learning_instructor_payout_request_to_batch',
  'from public.learning_instructor_payout_requests request_row
      where request_row.instructor_id=new.instructor_id
        and request_row.status in',
  'from public.learning_instructor_payout_requests pending_request
      where pending_request.instructor_id=new.instructor_id
        and pending_request.status in');
select pg_temp.patch_payout('public.attach_learning_instructor_payout_request_to_batch',
  'new.withdrawal_request_id := request_id;',
  'new.transfer_fee_minor := request_row.transfer_fee_minor;
  new.withdrawal_request_id := request_id;');
select pg_temp.patch_payout('public.attach_learning_instructor_payout_request_to_batch',
  'if request_id is null then',
  'if request_id is null then
    if new.amount_minor<10000 then raise exception ''Payout batch is below the NGN 100 minimum'' using errcode=''22023''; end if;
    new.transfer_fee_minor := public.learning_ngn_transfer_fee_v1(new.amount_minor);
    if new.transfer_fee_minor is null then raise exception ''Payout total is between Paystack fee tiers; wait for more earnings'' using errcode=''22023''; end if;');
select pg_temp.patch_payout('public.prevent_learning_instructor_payout_batch_mutation',
  'and old.amount_minor is not distinct from new.amount_minor',
  'and old.transfer_fee_minor is not distinct from new.transfer_fee_minor
    and old.amount_minor is not distinct from new.amount_minor');
select pg_temp.patch_payout('public.prevent_learning_instructor_payout_request_mutation',
  'or old.requested_amount_minor is distinct from new.requested_amount_minor',
  'or old.transfer_fee_minor is distinct from new.transfer_fee_minor
    or old.requested_amount_minor is distinct from new.requested_amount_minor');
select pg_temp.patch_payout('public.begin_learning_instructor_live_payout_batch_transfer',
  'or checked_total<100000 then','or checked_total<10000 then');
select pg_temp.patch_payout('public.begin_learning_instructor_live_payout_batch_transfer',
  'profile_row.recipient_code,profile_row.provider_recipient_id,batch_row.amount_minor,',
  'profile_row.recipient_code,profile_row.provider_recipient_id,batch_row.amount_minor-batch_row.transfer_fee_minor,');
select pg_temp.patch_payout('public.begin_learning_instructor_live_payout_batch_transfer',
  'return query select new_attempt_id,new_reference,profile_row.recipient_code,
    batch_row.amount_minor,batch_row.currency,true;',
  'return query select new_attempt_id,new_reference,profile_row.recipient_code,
    batch_row.amount_minor-batch_row.transfer_fee_minor,batch_row.currency,true;');
select pg_temp.patch_payout('public.begin_learning_instructor_live_payout_batch_transfer',
  'jsonb_build_object(''batch_reference'',batch_row.batch_reference,''amount_minor'',batch_row.amount_minor,',
  'jsonb_build_object(''batch_reference'',batch_row.batch_reference,''amount_minor'',batch_row.amount_minor-batch_row.transfer_fee_minor,
      ''gross_amount_minor'',batch_row.amount_minor,''transfer_fee_minor'',batch_row.transfer_fee_minor,');
select pg_temp.patch_payout('public.process_paystack_live_instructor_payout_batch_event',
  'if attempt.amount_minor<>ev.amount_minor',
  'if attempt.amount_minor<>ev.amount_minor');
select pg_temp.patch_payout('public.process_paystack_live_instructor_payout_batch_event',
  'ev.amount_minor<>batch_row.amount_minor',
  'ev.amount_minor<>(batch_row.amount_minor-batch_row.transfer_fee_minor)',2);
-- Reclassify the real net recipient transfer and the Paystack transfer fee as
-- separate asset outflows. Allocate a batch fee across members deterministically
-- so the final ledger remains balanced even when individual earnings are small.
select pg_temp.patch_payout('public.process_paystack_live_instructor_payout_batch_event',
  'item_ineligible boolean:=false; ledger_key bigint; event_outcome text;',
  'item_ineligible boolean:=false; ledger_key bigint; event_outcome text;
  fee_allocated_minor bigint:=0; fee_share_minor bigint:=0; settled_minor bigint:=0;');
select pg_temp.patch_payout('public.process_paystack_live_instructor_payout_batch_event',
  'loop
    insert into public.learning_ledger_transactions(order_id,transaction_type,currency,description)',
  'loop
    settled_minor:=settled_minor+member_row.amount_minor;
    fee_share_minor:=floor(batch_row.transfer_fee_minor::numeric*settled_minor/batch_row.amount_minor)::bigint-fee_allocated_minor;
    fee_allocated_minor:=fee_allocated_minor+fee_share_minor;
    insert into public.learning_ledger_transactions(order_id,transaction_type,currency,description)');
select pg_temp.patch_payout('public.process_paystack_live_instructor_payout_batch_event',
  $old$(ledger_key,2,'asset.paystack_transfer_clearing',-member_row.amount_minor,member_row.currency,
        'learning_instructor_payout_batch',batch_row.batch_reference||':'||member_row.earning_id::text);$old$,
  $new$(ledger_key,2,case when fee_share_minor=member_row.amount_minor then 'asset.paystack_transfer_fee_clearing'
        else 'asset.paystack_transfer_clearing' end,
        coalesce(nullif(fee_share_minor-member_row.amount_minor,0),-fee_share_minor),member_row.currency,
        'learning_instructor_payout_batch',batch_row.batch_reference||':'||member_row.earning_id::text);
    if fee_share_minor>0 and fee_share_minor<member_row.amount_minor then
      insert into public.learning_ledger_entries(transaction_id,line_number,account_code,amount_minor,currency,counterparty_type,counterparty_reference)
      values(ledger_key,3,'asset.paystack_transfer_fee_clearing',-fee_share_minor,member_row.currency,
        'learning_instructor_payout_batch_fee',batch_row.batch_reference);
    end if;$new$);

-- Requests bind the provider fee at creation, with the existing locking,
-- authentication, eligibility, idempotency and reservation rules preserved.
select pg_temp.patch_payout('public.create_own_learning_live_payout_request',
  'if total_amount<100000 then raise exception ''Minimum payout amount is NGN 1,000''',
  'if total_amount<10000 then raise exception ''Minimum payout amount is NGN 100''');
select pg_temp.patch_payout('public.create_own_learning_live_payout_request',
  'new_id:=nextval(pg_get_serial_sequence(''public.learning_instructor_payout_requests'',''id''));',
  'if public.learning_ngn_transfer_fee_v1(total_amount) is null then raise exception ''Payout total is between Paystack fee tiers; wait for more earnings'' using errcode=''22023''; end if;
  new_id:=nextval(pg_get_serial_sequence(''public.learning_instructor_payout_requests'',''id''));');
select pg_temp.patch_payout('public.create_own_learning_live_payout_request',
  'requested_amount_minor,currency,status','requested_amount_minor,transfer_fee_minor,currency,status');
select pg_temp.patch_payout('public.create_own_learning_live_payout_request',
  'profile_row.id,total_amount,''NGN'',''pending'');',
  'profile_row.id,total_amount,public.learning_ngn_transfer_fee_v1(total_amount),''NGN'',''pending'');');
select pg_temp.patch_payout('public.get_own_learning_live_payout_request_state',
  'select totals.amount,totals.earning_count,100000::bigint,',
  'select totals.amount,totals.earning_count,10000::bigint,');

-- Validate the displayed quote inside the same transaction as the request.
create function public.request_quoted_ngn_withdrawal(p_idempotency_key text, p_gross bigint, p_fee bigint, p_profile bigint)
returns table(request_id bigint, request_reference text, requested_amount_minor bigint, status text, was_existing boolean)
language plpgsql security definer set search_path='' as $quoted$
declare saved record;
begin
  select * into strict saved from public.create_own_learning_live_payout_request(p_idempotency_key);
  if not exists(select 1 from public.learning_instructor_payout_requests r
    where r.id=saved.request_id and r.instructor_id=auth.uid() and r.payout_profile_id=p_profile
    and r.requested_amount_minor=p_gross and r.transfer_fee_minor=p_fee) then
    raise exception 'Withdrawal quote changed' using errcode='22023';
  end if;
  return query select saved.request_id,saved.request_reference,saved.requested_amount_minor,saved.status,saved.was_existing;
end $quoted$;
revoke all on function public.request_quoted_ngn_withdrawal(text,bigint,bigint,bigint) from public,anon;
grant execute on function public.request_quoted_ngn_withdrawal(text,bigint,bigint,bigint) to authenticated;
revoke execute on function public.create_own_learning_live_payout_request(text) from authenticated,anon,public;

-- Read-only wrappers expose immutable fee snapshots without changing existing
-- RPC return contracts used elsewhere in the application.
create function public.list_own_learning_live_payout_requests_with_fee(p_limit integer default 20)
returns table(
  request_id bigint,request_reference text,requested_amount_minor bigint,transfer_fee_minor bigint,currency text,
  status text,requested_at timestamptz,batch_reference text,batch_amount_minor bigint,batch_status text,
  account_last4 text,bank_name text
)
language sql stable security definer set search_path to '' as $function$
  select listed.request_id,listed.request_reference,listed.requested_amount_minor,request_row.transfer_fee_minor,
    listed.currency,listed.status,listed.requested_at,listed.batch_reference,listed.batch_amount_minor,
    listed.batch_status,listed.account_last4,listed.bank_name
  from public.list_own_learning_live_payout_requests(p_limit) listed
  join public.learning_instructor_payout_requests request_row on request_row.id=listed.request_id;
$function$;
revoke all on function public.list_own_learning_live_payout_requests_with_fee(integer) from public,anon;
grant execute on function public.list_own_learning_live_payout_requests_with_fee(integer) to authenticated;

create function public.list_learning_instructor_live_payout_requests_with_fee(p_operator_id uuid,p_limit integer default 100)
returns table(
  request_id bigint,request_reference text,instructor_id uuid,instructor_name text,instructor_email text,
  payout_profile_id bigint,bank_name text,account_name text,account_last4 text,requested_amount_minor bigint,
  transfer_fee_minor bigint,currency text,status text,requested_at timestamptz,batch_reference text,
  batch_amount_minor bigint,batch_status text
)
language sql stable security definer set search_path to '' as $function$
  select listed.request_id,listed.request_reference,listed.instructor_id,listed.instructor_name,listed.instructor_email,
    listed.payout_profile_id,listed.bank_name,listed.account_name,listed.account_last4,listed.requested_amount_minor,
    request_row.transfer_fee_minor,listed.currency,listed.status,listed.requested_at,listed.batch_reference,
    listed.batch_amount_minor,listed.batch_status
  from public.list_learning_instructor_live_payout_requests(p_operator_id,p_limit) listed
  join public.learning_instructor_payout_requests request_row on request_row.id=listed.request_id;
$function$;
revoke all on function public.list_learning_instructor_live_payout_requests_with_fee(uuid,integer) from public,anon,authenticated;
grant execute on function public.list_learning_instructor_live_payout_requests_with_fee(uuid,integer) to postgres,service_role;

create function public.list_learning_instructor_live_payout_batches_with_fee(p_operator_id uuid,p_limit integer default 100)
returns table(
  batch_id bigint,batch_reference text,instructor_id uuid,instructor_name text,instructor_email text,
  payout_profile_id bigint,bank_name text,account_name text,account_last4 text,amount_minor bigint,
  transfer_fee_minor bigint,currency text,status text,member_count bigint,assembled_at timestamptz,
  attempt_id bigint,attempt_reference text,attempt_status text,provider_status text,provider_transfer_code text,attempted_at timestamptz
)
language sql stable security definer set search_path to '' as $function$
  select listed.batch_id,listed.batch_reference,listed.instructor_id,listed.instructor_name,listed.instructor_email,
    listed.payout_profile_id,listed.bank_name,listed.account_name,listed.account_last4,listed.amount_minor,
    batch_row.transfer_fee_minor,listed.currency,listed.status,listed.member_count,listed.assembled_at,
    listed.attempt_id,listed.attempt_reference,listed.attempt_status,listed.provider_status,
    listed.provider_transfer_code,listed.attempted_at
  from public.list_learning_instructor_live_payout_batches(p_operator_id,p_limit) listed
  join public.learning_instructor_payout_batches batch_row on batch_row.id=listed.batch_id;
$function$;
revoke all on function public.list_learning_instructor_live_payout_batches_with_fee(uuid,integer) from public,anon,authenticated;
grant execute on function public.list_learning_instructor_live_payout_batches_with_fee(uuid,integer) to postgres,service_role;

notify pgrst, 'reload schema';
commit;
