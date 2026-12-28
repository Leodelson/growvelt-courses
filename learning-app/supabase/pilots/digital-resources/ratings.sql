begin;
-- Reuse the same resource slot after rejection. Keep every upload immutable
-- and subject to the existing version, size, ownership and daily caps.
alter table resource_pilot.listings add column revision_resource uuid references resource_pilot.resources(id);
create or replace function resource_pilot.change_listing(op text, lid uuid, rev integer, payload jsonb,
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
    v:=resource_pilot.reserve(actor,item.title,file_bytes,file_hash,'pilot-v1',item.revision_resource);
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

create table resource_pilot.feedback (
  version_id uuid references resource_pilot.versions(id),
  learner uuid references auth.users(id) on delete cascade,
  stars smallint check (stars between 1 and 5),
  liked boolean not null default false,
  primary key(version_id,learner)
);
alter table resource_pilot.feedback enable row level security;
create view resource_pilot.readers as
  select version_id,learner from resource_pilot.claims where revoked_at is null
  union all
  select version_id,buyer from resource_pilot.orders where channel='live' and state='paid';
create view resource_pilot.scores as
  select f.version_id, round(avg(f.stars),1) as average, count(f.stars) as votes,
    count(*) filter(where f.liked) as likes
  from resource_pilot.feedback f
  where exists(select from resource_pilot.readers r where r.version_id=f.version_id and r.learner=f.learner)
  group by f.version_id;
revoke all on resource_pilot.feedback,resource_pilot.readers,resource_pilot.scores from public,anon,authenticated,service_role;

create function public.resource_library_action(principal uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; section text; items jsonb; vid uuid;
begin
  if operation in ('rate','like') then
    select a.version_id into strict vid from resource_pilot.available a
      join resource_pilot.listings l on l.id=a.id and l.owner_id<>principal
      join resource_pilot.distribution d on d.version_id=a.version_id and d.channel='live'
      join resource_pilot.market m on m.channel=d.channel and m.public_catalog
      where a.id=(payload->>'id')::uuid and a.published_at is not null
      and exists(select from auth.users where id=principal and email_confirmed_at is not null and email is not null)
      and exists(select from resource_pilot.settings where intake)
      and exists(select from resource_pilot.readers r where r.learner=principal and r.version_id=a.version_id);
    if operation='rate' and jsonb_typeof(payload->'stars')='number' and payload->>'stars' ~ '^[1-5]$' then
      insert into resource_pilot.feedback(version_id,learner,stars) values(vid,principal,(payload->>'stars')::smallint)
      on conflict(version_id,learner) do update set stars=excluded.stars;
    elsif operation='like' and jsonb_typeof(payload->'liked')='boolean' then
      insert into resource_pilot.feedback(version_id,learner,liked) values(vid,principal,(payload->>'liked')::boolean)
      on conflict(version_id,learner) do update set liked=excluded.liked;
    else raise insufficient_privilege; end if;
    return jsonb_build_object('ok',true);
  end if;
  -- Reset only an unpublished rejected version. Owner, revision and intake
  -- checks in change_listing run in this same transaction before commit.
  if operation='save' and payload->>'id' is not null then
    perform from resource_pilot.settings where intake for update;
    update resource_pilot.listings l set version_id=null,
      revision_resource=(select resource_id from resource_pilot.versions where id=l.version_id)
      where l.id=(payload->>'id')::uuid and l.owner_id=principal and l.revision=(payload->>'revision')::int
      and l.published_at is null and exists(select from resource_pilot.distribution where version_id=l.version_id and channel='live')
      and not exists(select from resource_pilot.delivery where version_id=l.version_id)
      and (exists(select from resource_pilot.reviews where version_id=l.version_id and not approved)
        or exists(select from resource_pilot.inspections where version_id=l.version_id and not clean));
  end if;
  result:=public.resource_cover_action(principal,operation,payload);
  if operation='list' then
    foreach section in array array['catalogue','studio'] loop
      select coalesce(jsonb_agg(e.item || jsonb_build_object(
        'averageRating',s.average,'ratingCount',coalesce(s.votes,0),'likes',coalesce(s.likes,0),
        'myRating',f.stars,'liked',coalesce(f.liked,false)) order by e.ord),'[]'::jsonb)
      into items from jsonb_array_elements(result->section) with ordinality as e(item,ord)
      join resource_pilot.listings l on l.id=(e.item->>'id')::uuid
      left join resource_pilot.scores s on s.version_id=l.version_id
      left join resource_pilot.feedback f on f.version_id=l.version_id and f.learner=principal;
      result:=jsonb_set(result,array[section],items);
    end loop;
  end if;
  return result;
end $$;
revoke all on function public.resource_library_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.resource_library_action(uuid,text,jsonb) to service_role;

create or replace function public.resource_public_catalogue()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t),'[]'::jsonb) from (
    select a.id,a.title,a.summary,a.kind,a.naira,l.cover,s.average as "averageRating",
      coalesce(s.votes,0) as "ratingCount",coalesce(s.likes,0) as likes
    from resource_pilot.available a join resource_pilot.listings l on l.id=a.id
    join resource_pilot.distribution d on d.version_id=a.version_id and d.channel='live'
    join resource_pilot.market m on m.channel=d.channel and m.public_catalog
    left join resource_pilot.scores s on s.version_id=a.version_id
    where a.published_at is not null and (a.naira=0 or m.selling)
    and exists(select from resource_pilot.settings where intake)
    order by a.published_at desc,a.id limit 20
  ) t
$$;
notify pgrst,'reload schema';
commit;
