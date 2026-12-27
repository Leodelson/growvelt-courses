-- A single invitation-only test receipt. No course, claim, payout or revenue writes.
begin;
set local lock_timeout='2s';
create table resource_pilot.checkout_trial(
  singleton boolean primary key default true check(singleton),
  ref uuid unique not null default gen_random_uuid(),
  buyer uuid not null references resource_pilot.testers,
  version_id uuid not null references resource_pilot.delivery,
  checkout_url text check(checkout_url ~ '^https://checkout[.]paystack[.]com/[A-Za-z0-9_-]+$'),
  transaction_id bigint unique check(transaction_id>0),
  charged integer, fee integer,
  verified_at timestamptz, reversed_at timestamptz,
  expires_at timestamptz not null default now()+interval '7 days',
  check((verified_at is null and transaction_id is null and charged is null and fee is null)
     or (verified_at is not null and transaction_id is not null and checkout_url is null
         and charged is not null and fee is not null and fee between 0 and charged
         and (charged=400000 or charged=400000+fee))),
  check(reversed_at is null or verified_at is not null)
);
alter table resource_pilot.checkout_trial enable row level security;
revoke all on resource_pilot.checkout_trial from public,anon,authenticated,service_role;
insert into resource_pilot.checkout_trial(buyer,version_id)
select c.learner,a.version_id from resource_pilot.available a
join resource_pilot.claims c using(version_id)
join resource_pilot.testers t on t.id=c.learner
join resource_pilot.versions v on v.id=a.version_id and v.declared_by<>c.learner
where a.published_at is not null and a.naira=0 and c.revoked_at is null
and a.sha256='8b1ff9b23703eafd8e3bdc6001498e0c9af779478774deb0f239424da7655e30';
do $$begin
 if not exists(select from resource_pilot.checkout_trial) then raise exception 'Missing trial guide'; end if;
end$$;
create function public.learning_resource_trial(principal uuid,operation text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t resource_pilot.checkout_trial; v resource_pilot.versions;
begin
 select o.* into strict t from resource_pilot.checkout_trial o
 join resource_pilot.testers u on u.id=o.buyer
 join auth.users a on a.id=u.id and a.email_confirmed_at is not null
 join resource_pilot.available l on l.version_id=o.version_id and l.published_at is not null
 where o.buyer=principal and o.expires_at>now() and exists(select from resource_pilot.settings where intake)
 for update of o;
 if operation='reverse' and t.verified_at is not null then
   update resource_pilot.checkout_trial set reversed_at=now() where ref=t.ref and reversed_at is null;
   return jsonb_build_object('state','reversed','platform',0,'instructor',0);
 elsif operation='download' and t.verified_at is not null and t.reversed_at is null then
   perform from resource_pilot.settings for update;
   if (select count(*) from resource_pilot.activity where action in ('download','review_file') and occurred_at>now()-interval '30 days')>=100 then raise insufficient_privilege; end if;
   insert into resource_pilot.activity(actor,action,item) values(principal,'download',t.ref);
   select * into strict v from resource_pilot.versions where id=t.version_id;
   return jsonb_build_object('key',v.object_key,'digest',v.sha256,'bytes',v.bytes);
 elsif operation='status' then
   if t.reversed_at is not null then return jsonb_build_object('state','reversed','platform',0,'instructor',0); end if;
   if t.verified_at is not null then return jsonb_build_object('state','verified','platform',1000,'instructor',3000); end if;
   return jsonb_build_object('state','pending','url',t.checkout_url);
 end if;
 raise insufficient_privilege;
end$$;
revoke all on function public.learning_resource_trial from public,anon,authenticated;
grant execute on function public.learning_resource_trial to service_role;
commit;
