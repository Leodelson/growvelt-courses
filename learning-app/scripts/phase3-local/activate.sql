-- Separate reviewed cutover only. Use one transaction and abort on unexpected schema.
begin;
set local lock_timeout='2s';
-- Prevent a rollout from silently interrupting a currently attributed live seller.
-- Unattributed legacy courses keep existing access but cannot start a paid order.
do $inventory$
declare seller uuid;
begin
  for seller in
    select instructor_id from public.learning_courses where status='published' and instructor_id is not null
      and not is_free and not company_test_mode_only
    union select instructor_id from public.learning_subscription_plans where status='active' and payment_domain='live'
    union select l.owner_id from resource_pilot.listings l join resource_pilot.distribution d on d.version_id=l.version_id
      where d.channel='live' and l.published_at is not null and l.naira>0
  loop
    perform growvelt_eligibility.require_seller(seller);
  end loop;
end $inventory$;
create function growvelt_eligibility.publication() returns trigger
language plpgsql security definer set search_path='' as $gate$
begin
  if tg_table_name='learning_courses' then
    if new.status='published' and new.company_test_mode_only is not true then
      if new.is_free and coalesce(new.price_amount,0)=0 then return new; end if;
      if new.price_currency is distinct from 'NGN' or coalesce(new.price_amount,0)<=0 or new.is_free is not false
        then raise exception 'Paid sales unavailable' using errcode='P7301'; end if;
      perform growvelt_eligibility.require_seller(new.instructor_id);
    end if;
  elsif tg_table_name='listings' then
    if new.published_at is not null and new.naira>0 and not exists(
       select from resource_pilot.distribution d where d.version_id=new.version_id and d.channel='test')
      then perform growvelt_eligibility.require_seller(new.owner_id); end if;
  elsif new.payment_domain='live' and new.status='active' then
    if new.currency is distinct from 'NGN' then raise exception 'Paid sales unavailable' using errcode='P7301'; end if;
    perform growvelt_eligibility.require_seller(new.instructor_id);
  end if;
  return new;
end $gate$;
revoke all on function growvelt_eligibility.publication() from public, anon, authenticated, service_role;
create trigger eligibility_course before insert or update of status,price_amount,price_currency,is_free,instructor_id,company_test_mode_only on public.learning_courses
for each row execute function growvelt_eligibility.publication();
create trigger eligibility_resource before insert or update of published_at,owner_id,naira,version_id on resource_pilot.listings
for each row execute function growvelt_eligibility.publication();
create trigger eligibility_plan before insert or update of status,payment_domain,instructor_id,currency,amount_minor on public.learning_subscription_plans
for each row execute function growvelt_eligibility.publication();

-- Insert checks inside the existing privileged functions. Preserve their signatures,
-- owner, permissions, locks, purchase recovery and settlement logic.
do $patch$
declare item record; definition text;
begin
  for item in select * from (values
    ('initialize_paystack_live_learning_order','terms_version := public.resolve_learning_commercial_terms_version(course_row.id, course_row.instructor_id);',
     'perform growvelt_eligibility.require_seller(course_row.instructor_id);'),
    ('begin_own_learning_live_subscription_plan','select * into request_row from public.learning_live_subscription_plan_requests request',
     'perform growvelt_eligibility.require_seller(p_instructor_id);'),
    ('begin_own_learning_live_subscription_checkout','select * into attempt_row',
     'perform growvelt_eligibility.require_seller((select instructor_id from public.learning_subscription_plans where id=p_plan_id and currency=''NGN'' and payment_domain=''live'' for share));'),
    ('resource_market','if domain=''live'' and not exists(select from public.learning_instructor_payout_profiles',
     'if domain=''live'' then perform growvelt_eligibility.require_seller(rec.owner_id); end if;')
  ) v(routine,anchor,guard) loop
    select pg_get_functiondef(oid) into strict definition from pg_proc
      where pronamespace='public'::regnamespace and proname=item.routine and prosecdef;
    if array_length(string_to_array(definition,item.anchor),1)<>2 or position('growvelt_eligibility.' in definition)>0
      then raise exception 'Unexpected routine %',item.routine; end if;
    execute replace(definition,item.anchor,item.guard||chr(10)||item.anchor);
  end loop;
end $patch$;
commit;
