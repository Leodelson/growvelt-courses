begin;
create table resource_pilot.delivery (
  version_id uuid primary key references resource_pilot.versions(id),
  disabled boolean not null default false
);
create table resource_pilot.claims (
  learner uuid not null references auth.users(id),
  version_id uuid not null references resource_pilot.delivery(version_id),
  claimed_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key(learner,version_id)
);
alter table resource_pilot.delivery enable row level security;
alter table resource_pilot.claims enable row level security;
revoke all on resource_pilot.delivery,resource_pilot.claims from public,anon,authenticated,service_role;

-- Delisting prevents new claims. An explicit safety block also stops previous downloads.
create view resource_pilot.available as
select l.id,l.version_id,l.title,l.summary,l.kind,l.naira,v.sha256,l.published_at
from resource_pilot.listings l
join resource_pilot.versions v on v.id=l.version_id and v.declared_by=l.owner_id
join resource_pilot.delivery d on d.version_id=v.id and not d.disabled
join resource_pilot.inspections i on i.version_id=v.id and i.clean
join resource_pilot.reviews r on r.version_id=v.id and r.approved and r.reviewer_id<>l.owner_id
join public.instructor_profiles p on p.user_id=l.owner_id and p.approval_status='approved'
join resource_pilot.invited a on a.instructor_id=l.owner_id;
revoke all on resource_pilot.available from public,anon,authenticated,service_role;

create function resource_pilot.claim_free(lid uuid) returns void
language plpgsql security definer set search_path='' as $$
declare vid uuid;
begin
  perform from resource_pilot.settings where intake for update;
  if not found or auth.uid() is null then raise insufficient_privilege; end if;
  select version_id into vid from resource_pilot.available where id=lid and published_at is not null and naira=0;
  if not found or exists(select from resource_pilot.claims where version_id=vid and learner=auth.uid() and revoked_at is not null)
    then raise insufficient_privilege; end if;
  insert into resource_pilot.claims(learner,version_id) values(auth.uid(),vid) on conflict do nothing;
end $$;
revoke all on function resource_pilot.claim_free from public,anon,authenticated,service_role;
create view resource_pilot.my_resources as
select a.*,c.claimed_at from resource_pilot.available a
join resource_pilot.claims c on c.version_id=a.version_id
where c.learner=auth.uid() and c.revoked_at is null;
revoke all on resource_pilot.my_resources from public,anon,authenticated,service_role;
commit;
