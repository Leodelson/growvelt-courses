begin;
create table resource_pilot.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  title text not null check(length(btrim(title)) between 1 and 120),
  summary text not null check(length(btrim(summary)) between 1 and 800),
  kind text not null check(kind in ('Worksheet','Ebook','Template','Guide','Study notes')),
  naira integer not null check(naira between 0 and 1000000),
  revision integer not null default 1,
  version_id uuid unique references resource_pilot.versions(id),
  published_at timestamptz
);
alter table resource_pilot.listings enable row level security;
revoke all on resource_pilot.listings from public,anon,authenticated,service_role;

-- Private operator interface. Resolve identity from a trusted session, never form data.
create function resource_pilot.change_listing(op text, lid uuid, rev integer, payload jsonb,
  file_hash text default null, file_bytes integer default null)
returns resource_pilot.listings language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); item resource_pilot.listings; v resource_pilot.versions;
begin
  perform from resource_pilot.settings where intake for update;
  if not found or not exists(select from resource_pilot.invited i join public.instructor_profiles p
    on i.instructor_id=p.user_id where p.user_id=actor and p.approval_status='approved')
  then raise insufficient_privilege; end if;
  if lid is null then
    if op is distinct from 'save' then raise insufficient_privilege; end if;
    if (select count(*) from resource_pilot.listings where owner_id=actor)>=5
      or (select count(*) from resource_pilot.listings)>=20 then raise exception 'Listing quota reached'; end if;
    insert into resource_pilot.listings(owner_id,title,summary,kind,naira)
    values(actor,btrim(payload->>'title'),btrim(payload->>'summary'),payload->>'kind',(payload->>'naira')::integer)
    returning * into item;
    return item;
  end if;
  select * into item from resource_pilot.listings where id=lid and owner_id=actor and revision=rev for update;
  if not found then raise insufficient_privilege; end if;
  if op='save' and item.version_id is null then
    update resource_pilot.listings set title=btrim(payload->>'title'),summary=btrim(payload->>'summary'),
      kind=payload->>'kind',naira=(payload->>'naira')::integer where id=lid;
  elsif op='submit' and item.version_id is null and payload->'rights'='true'::jsonb then
    v:=resource_pilot.reserve(actor,item.title,file_bytes,file_hash,'pilot-v1');
    update resource_pilot.listings set version_id=v.id where id=lid;
  elsif op='publish' and item.published_at is null and exists(
    select from resource_pilot.versions f join resource_pilot.reviews r on r.version_id=f.id
    join resource_pilot.inspections i on i.version_id=f.id
    join storage.objects o on o.name=f.object_key and o.bucket_id='learning-resource-quarantine'
    where f.id=item.version_id and f.declared_by=actor and f.sha256=file_hash and f.bytes=file_bytes
      and r.approved and r.reviewer_id<>actor and i.clean and (o.metadata->>'size')::bigint=f.bytes
      and o.metadata->>'mimetype'='application/pdf'
  ) then
    update resource_pilot.listings set published_at=now() where id=lid;
  elsif op='withdraw' and item.published_at is not null then
    update resource_pilot.listings set published_at=null where id=lid;
  else raise insufficient_privilege;
  end if;
  update resource_pilot.listings set revision=revision+1 where id=lid returning * into item;
  return item;
end $$;
revoke all on function resource_pilot.change_listing from public,anon,authenticated,service_role;
commit;
