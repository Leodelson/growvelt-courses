-- Apply once after private.sql. No changes to course, subscription or company tables.
begin;
create table resource_pilot.market (
 singleton boolean primary key default true check(singleton),
 channel text not null default 'off' check(channel in ('off','test','live')),
 public_catalog boolean not null default false,
 selling boolean not null default false,
 check(not public_catalog or channel='live')
);
insert into resource_pilot.market default values;
create table resource_pilot.distribution (
 version_id uuid primary key references resource_pilot.versions,
 channel text not null check(channel in ('test','live')),
 consent_at timestamptz not null default now()
);
create table resource_pilot.orders (
 id uuid primary key default gen_random_uuid(),
 channel text not null check(channel in ('test','live')),
 buyer uuid not null references auth.users, contact text not null,
 seller uuid not null references auth.users, version_id uuid not null references resource_pilot.delivery,
 price integer not null check(price between 10000 and 100000000),
 terms text not null, hold_days integer not null check(hold_days between 0 and 365),
 state text not null default 'pending' check(state in ('pending','paid','review','refunded')),
 created_at timestamptz not null default now(), checkout_url text,
 provider_id text, charged integer, fee integer, paid_at timestamptz, refund_id text,
 unique(channel,provider_id), unique(channel,refund_id), check(buyer<>seller)
);
create unique index resource_open_order on resource_pilot.orders(buyer,version_id) where state<>'refunded';
create index resource_seller on resource_pilot.orders(seller,created_at);
create table resource_pilot.entries (
 sale uuid references resource_pilot.orders, kind text check(kind in ('sale','refund')),
 instructor integer not null, platform integer not null, recorded_at timestamptz default now(),
 primary key(sale,kind)
);
create table resource_pilot.remittances (
 sale uuid primary key references resource_pilot.orders, recipient text not null, operator_id uuid not null,
 reference text unique not null default 'gres-'||replace(gen_random_uuid()::text,'-',''),
 reserved_at timestamptz default now(), settled_at timestamptz, reversed_at timestamptz
);
create table resource_pilot.notices (
 sale uuid references resource_pilot.orders, event_key text, received_at timestamptz default now(),
 primary key(sale,event_key)
);
do $$declare t text; begin
 foreach t in array array['market','distribution','orders','entries','remittances','notices'] loop
 execute format('alter table resource_pilot.%I enable row level security',t);
 execute format('revoke all on resource_pilot.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
create function public.resource_transfer_order(transfer_ref text, domain text)
returns uuid language sql security definer set search_path='' as $$
 select o.id from resource_pilot.orders o join resource_pilot.remittances r on r.sale=o.id
 where r.reference=transfer_ref and o.channel=domain
$$;
revoke all on function public.resource_transfer_order from public,anon,authenticated;
grant execute on function public.resource_transfer_order to service_role;
-- Called only by the server. The browser has no access to the provider operations.
create function public.resource_settle(target uuid, domain text, op text, evidence jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o resource_pilot.orders; tx text:=evidence->>'tx'; n integer:=(evidence->>'amount')::int;
 f integer:=(evidence->>'fee')::int; rem resource_pilot.remittances;
begin
 select * into strict o from resource_pilot.orders where id=target and channel=domain for update;
 if op='lookup' then
  return jsonb_build_object('email',o.contact,'price',o.price,'tx',o.provider_id,'charged',o.charged,'state',o.state);
 elsif op='url' and o.state='pending' and evidence->>'url' ~ '^https://checkout[.]paystack[.]com/[a-zA-Z0-9_-]+$' then
  update resource_pilot.orders set checkout_url=coalesce(checkout_url,evidence->>'url') where id=target;
 elsif op='paid' then
  if (tx ~ '^[0-9]+$' and n>=o.price and f between 0 and n and (n=o.price or n-o.price=f)
   and (evidence->>'price')::int=o.price and lower(evidence->>'email')=lower(o.contact)) is not true then raise insufficient_privilege; end if;
  if o.provider_id is not null then
   if o.provider_id<>tx or o.charged<>n or o.fee<>f then raise insufficient_privilege; end if;
   return jsonb_build_object('state',o.state);
  end if;
  update resource_pilot.orders set provider_id=tx,charged=n,fee=f,paid_at=now(),checkout_url=null,
    state=case when state='pending' and exists(select from resource_pilot.available where version_id=o.version_id)
    then 'paid' else 'review' end where id=target returning * into o;
  insert into resource_pilot.entries values(target,'sale',o.price*3/4,o.price/4,now());
 elsif op='hold' then
  insert into resource_pilot.notices values(target,evidence->>'key',now()) on conflict do nothing;
  if found then update resource_pilot.orders set state='review' where id=target and state<>'refunded'; end if;
 elsif op='refund' and (evidence->>'refund') ~ '^[0-9]+$' and o.provider_id=tx and n=o.charged then
  if o.refund_id is not null and o.refund_id<>evidence->>'refund' then raise insufficient_privilege; end if;
  update resource_pilot.orders set state='refunded',refund_id=evidence->>'refund' where id=target;
  insert into resource_pilot.entries select target,'refund',-instructor,-platform,now()
   from resource_pilot.entries where sale=target and kind='sale' on conflict do nothing;
 elsif op in ('settled','reversed') then
  select * into strict rem from resource_pilot.remittances where sale=target and reference=evidence->>'reference'
    and recipient=evidence->>'recipient' and n=o.price*3/4 for update;
  if op='reversed' then update resource_pilot.remittances set reversed_at=coalesce(reversed_at,now()) where sale=target;
  elsif rem.reversed_at is null then update resource_pilot.remittances set settled_at=coalesce(settled_at,now()) where sale=target; end if;
 else raise insufficient_privilege; end if;
 return jsonb_build_object('state',o.state);
end $$;
revoke all on function public.resource_settle from public,anon,authenticated;
grant execute on function public.resource_settle to service_role;
create function public.resource_market(principal uuid, operation text, payload jsonb, domain text, storefront boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  lid uuid:=(payload->>'id')::uuid;
  result jsonb; active boolean; instructor boolean; reviewer boolean;
  cfg resource_pilot.market; sale resource_pilot.orders; contact_email text; dest text;
  rec resource_pilot.listings; v resource_pilot.versions;
begin
  select * into strict cfg from resource_pilot.market where channel=domain and public_catalog=storefront;
  select email into strict contact_email from auth.users where id=principal and email_confirmed_at is not null
    and (cfg.public_catalog or exists(select from resource_pilot.testers where id=principal));
  if contact_email is null then raise insufficient_privilege; end if;
  perform set_config('request.jwt.claim.sub',principal::text,true);
  if auth.uid() is distinct from principal then raise insufficient_privilege; end if;
  select exists(select from resource_pilot.invited i join public.instructor_profiles p on p.user_id=i.instructor_id
    where i.instructor_id=principal and p.approval_status='approved') into instructor;
  reviewer:=public.is_growvelt_learning_admin() is true;
  if operation='list' then
    select intake into active from resource_pilot.settings;
    select jsonb_build_object('active',active,'market',domain,'publicCatalog',cfg.public_catalog,'checkout',cfg.selling,'instructor',instructor,'reviewer',reviewer,
      'catalogue',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'summary',a.summary,'kind',a.kind,
       'naira',a.naira,'owned',m.id is not null or coalesce(ord.state='paid',false),
       'pending',case when ord.state='pending' then ord.id end,
       'receipt',case when ord.state='paid' then ord.id end,
       'paymentState',case when ord.state='review' then 'Under review. Please contact support before paying again.' end,'published',a.published_at is not null and z.channel=domain,'mine',l.owner_id=principal) order by a.title)
       from resource_pilot.available a join resource_pilot.listings l on l.id=a.id
       left join resource_pilot.my_resources m on m.id=a.id
       left join resource_pilot.distribution z on z.version_id=a.version_id
       left join resource_pilot.orders ord on ord.buyer=principal and ord.version_id=a.version_id and ord.state<>'refunded'
       where (z.channel=domain and (a.published_at is not null or m.id is not null or ord.id is not null))
        or (z.version_id is null and m.id is not null and a.naira=0)),'[]'),
      'studio',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'summary',l.summary,'kind',l.kind,
       'revision',l.revision,'naira',l.naira,'mine',l.owner_id=principal,
       'status',case when l.published_at is not null then 'Published' when l.version_id is null then 'Draft'
       when r.approved then 'Approved' when not r.approved or not i.clean then 'Rejected'
       when i.clean then 'Review' when not exists(select from storage.objects obj
         join resource_pilot.versions ver on ver.object_key=obj.name
         where ver.id=l.version_id and obj.bucket_id='learning-resource-quarantine') then 'Upload incomplete'
       else 'Quarantined' end) order by l.id)
       from resource_pilot.listings l left join resource_pilot.inspections i on i.version_id=l.version_id
       left join resource_pilot.reviews r on r.version_id=l.version_id
       where (l.version_id is null or exists(select from resource_pilot.distribution where version_id=l.version_id and channel=domain)) and ((instructor and l.owner_id=principal) or (reviewer and i.clean and r.version_id is null))),'[]')) into result;
    return result || jsonb_build_object('sales',coalesce((select jsonb_agg(row_data) from (
     select o.id,l.title,o.state,o.price,o.fee,o.charged,o.paid_at+make_interval(days=>o.hold_days) as release,
       case when r.reversed_at is not null then 'Reversed' when r.settled_at is not null then 'Paid out'
       when r.sale is not null then 'Reserved' when o.state<>'paid' then 'Frozen'
       when now()<o.paid_at+make_interval(days=>o.hold_days) then 'On hold' else 'Eligible' end as payout,
       case when reviewer then r.reference end as transfer,
       case when reviewer and o.state='paid' and r.settled_at is null and r.reversed_at is null then r.recipient end as recipient,
       case when reviewer then o.provider_id end as transaction_id,
       (select sum(e.instructor) from resource_pilot.entries e where e.sale=o.id) as earning
     from resource_pilot.orders o join resource_pilot.listings l on l.version_id=o.version_id
     left join resource_pilot.remittances r on r.sale=o.id
     where o.channel=domain and (reviewer or o.seller=principal) and o.state<>'pending'
     order by o.created_at desc limit 100) row_data),'[]'));

  end if;
  select intake into active from resource_pilot.settings for update;
  if active is not true and operation not in ('download','block','verify','hold','reserve','reconcile') then raise insufficient_privilege; end if;
  if (select count(*) from resource_pilot.activity where actor=principal and occurred_at>now()-interval '1 hour')>=60
    then raise exception 'Pilot rate limit'; end if;
  if operation in ('download','review_file') and
    (select count(*) from resource_pilot.activity where actor=principal and action in ('download','review_file') and occurred_at>now()-interval '30 days')>=100
    then raise exception 'Pilot link limit'; end if;
  insert into resource_pilot.activity(actor,action,item) values(principal,operation,lid);
  select * into rec from resource_pilot.listings where id=lid;
  select * into v from resource_pilot.versions where id=rec.version_id;
  if operation='download' and rec.naira=0 and exists(select from resource_pilot.my_resources where id=lid)
    and not exists(select from resource_pilot.distribution where version_id=v.id) then
    return jsonb_build_object('key',v.object_key,'digest',v.sha256,'bytes',v.bytes);
  end if;
  if rec.version_id is not null and not exists(select from resource_pilot.distribution where version_id=v.id and channel=domain)
    then raise insufficient_privilege; end if;
  if operation='start' and cfg.selling and rec.owner_id<>principal and rec.naira>=100 and exists(
    select from resource_pilot.available where id=lid and published_at is not null) then
    if domain='live' and not exists(select from public.learning_instructor_payout_profiles
      where instructor_id=rec.owner_id and status='active' and currency='NGN' and provider='paystack'
      and provider_domain='live' and recipient_code is not null) then raise insufficient_privilege; end if;
    select * into sale from resource_pilot.orders where buyer=principal and version_id=v.id and state<>'refunded' for update;
    if found then
      if sale.state<>'pending' then raise insufficient_privilege; end if;
    else
      if (select count(*) from resource_pilot.orders where channel=domain)>=100
        or (select count(*) from resource_pilot.orders where buyer=principal and created_at>now()-interval '1 day')>=10
        then raise insufficient_privilege; end if;
      insert into resource_pilot.orders(channel,buyer,contact,seller,version_id,price,terms,hold_days)
       select domain,principal,case when domain='test' then 'growvelt-resource-test@example.com' else contact_email end,
         rec.owner_id,v.id,rec.naira*100,t.version,t.earnings_hold_days
       from (select * from public.learning_commercial_terms terms where terms.active and scope_type='platform'
         and effective_at<=now() and (retired_at is null or retired_at>now()) order by effective_at desc limit 1) t
       where t.commission_basis_points=2500 and t.instructor_share_basis_points=7500 and coalesce(t.reserve_basis_points,0)=0
       returning * into strict sale;
    end if;
    return jsonb_build_object('id',sale.id,'price',sale.price,'email',sale.contact,'url',sale.checkout_url);
  elsif operation='verify' then
    select * into strict sale from resource_pilot.orders where buyer=principal and id=lid and channel=domain and state in ('paid','pending');
    return jsonb_build_object('id',sale.id);
  elsif reviewer and operation in ('hold','reserve','reconcile') then
    select * into strict sale from resource_pilot.orders where id=lid and channel=domain for update;
    if operation='hold' and sale.state='paid' then
      update resource_pilot.orders set state='review' where id=lid;
    elsif operation='reserve' and sale.state='paid' and sale.seller<>principal and sale.buyer<>principal
      and now()>=sale.paid_at+make_interval(days=>sale.hold_days)
      and exists(select from resource_pilot.available where version_id=sale.version_id)
      and not exists(select from resource_pilot.orders s left join resource_pilot.remittances r on r.sale=s.id
        where s.channel=domain and s.seller=sale.seller and (s.state='review' or r.reversed_at is not null or
        (s.state='refunded' and r.sale is not null))) then
      select recipient_code into strict dest from public.learning_instructor_payout_profiles where instructor_id=sale.seller
       and status='active' and currency='NGN' and provider='paystack' and provider_domain=domain and recipient_code is not null for share;
      insert into resource_pilot.remittances(sale,recipient,operator_id) values(lid,dest,principal);
    elsif operation='reconcile' then
      return jsonb_build_object('id',lid,'transfer',(select r.reference from resource_pilot.remittances r where r.sale=lid));
    else raise insufficient_privilege; end if;
  elsif operation='save' then
    if jsonb_typeof(payload->'naira') is distinct from 'number' then raise insufficient_privilege; end if;
    rec:=resource_pilot.change_listing('save',lid,(payload->>'revision')::integer,payload);
    return jsonb_build_object('id',rec.id);
  elsif operation='submit' then
    if payload->>'consent' is distinct from 'market-v1' or rec.naira between 1 and 99 then raise insufficient_privilege; end if;
    if rec.version_id is not null then
      if instructor and rec.owner_id=principal and v.declared_by=principal and rec.revision=(payload->>'revision')::int
        and v.sha256=payload->>'digest' and v.bytes=(payload->>'bytes')::int and payload->'rights'='true'::jsonb
        and not exists(select from resource_pilot.inspections where version_id=v.id)
        and not exists(select from storage.objects where bucket_id='learning-resource-quarantine' and name=v.object_key)
      then return jsonb_build_object('key',v.object_key); end if;
      raise insufficient_privilege;
    end if;
    rec:=resource_pilot.change_listing('submit',lid,(payload->>'revision')::integer,payload,payload->>'digest',(payload->>'bytes')::int);
    select * into strict v from resource_pilot.versions where id=rec.version_id;
    insert into resource_pilot.distribution(version_id,channel) values(v.id,domain);
    return jsonb_build_object('key',v.object_key);
  elsif operation in ('review_file','approve','reject') and reviewer and v.declared_by<>principal
    and exists(select from resource_pilot.inspections where version_id=v.id and clean)
    and not exists(select from resource_pilot.reviews where version_id=v.id) then
    if operation='review_file' then return jsonb_build_object('key',v.object_key,'digest',v.sha256,'bytes',v.bytes); end if;
    perform resource_pilot.review(v.id,operation='approve');
    if operation='approve' then insert into resource_pilot.delivery(version_id) values(v.id); end if;
  elsif operation='block' and reviewer then
    update resource_pilot.delivery set disabled=true where version_id=v.id;
    if not found then raise insufficient_privilege; end if;
  elsif operation in ('publish','withdraw') then
    if operation='publish' and rec.naira<>0 and (not cfg.selling or payload->'freeOnly'='true'::jsonb) then raise insufficient_privilege; end if;
    if operation='publish' and not exists(select from resource_pilot.delivery where version_id=v.id and not disabled)
      then raise insufficient_privilege; end if;
    perform resource_pilot.change_listing(operation,lid,(payload->>'revision')::integer,'{}',v.sha256,v.bytes);
  elsif operation='claim' then
    perform resource_pilot.claim_free(lid);
  elsif operation='download' and (exists(select from resource_pilot.my_resources where id=lid)
   or exists(select from resource_pilot.orders o join resource_pilot.available a on a.version_id=o.version_id
      where o.buyer=principal and o.state='paid' and a.id=lid and o.channel=domain)) then
    return jsonb_build_object('key',v.object_key,'digest',v.sha256,'bytes',v.bytes);
  else raise insufficient_privilege;
  end if;
  return '{"ok":true}';
end $$;
revoke all on function public.resource_market from public,anon,authenticated;
grant execute on function public.resource_market to service_role;
commit;
