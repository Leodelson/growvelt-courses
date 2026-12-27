-- Phase 2 candidate only. Outside migrations until capacity and release review.
begin;
create schema resource_pilot;
revoke all on schema resource_pilot from public, anon, authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('learning-resource-quarantine','learning-resource-quarantine',false,10000000,array['application/pdf']);

-- Even a pre-existing permissive bucket policy must not allow direct client access.
create policy resource_pilot_isolation on storage.objects as restrictive
for all to anon, authenticated
using (bucket_id <> 'learning-resource-quarantine')
with check (bucket_id <> 'learning-resource-quarantine');

create table resource_pilot.settings (
  singleton boolean primary key default true check(singleton),
  intake boolean not null default false
);
insert into resource_pilot.settings default values;
create table resource_pilot.invited (
  instructor_id uuid primary key references auth.users(id)
);
create table resource_pilot.resources (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null references auth.users(id),
  title text not null check(char_length(btrim(title)) between 1 and 120),
  created_at timestamptz not null default now()
);
create table resource_pilot.versions (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references resource_pilot.resources(id),
  object_key text generated always as (resource_id::text || '/' || id::text || '.pdf') stored unique,
  bytes integer not null check(bytes between 1 and 10000000),
  sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
  declared_by uuid not null references auth.users(id),
  rights_version text not null check(rights_version='pilot-v1'),
  declared_at timestamptz not null default now(),
  unique(resource_id,sha256)
);
-- No scan result means quarantined. A rejection requires a new version.
create table resource_pilot.inspections (
  version_id uuid primary key references resource_pilot.versions(id),
  scanner text not null check(length(btrim(scanner)) between 1 and 160),
  clean boolean not null,
  inspected_at timestamptz not null default now()
);
create table resource_pilot.reviews (
  version_id uuid primary key references resource_pilot.versions(id),
  reviewer_id uuid not null references auth.users(id),
  approved boolean not null,
  reviewed_at timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['settings','invited','resources','versions','inspections','reviews'] loop
    execute format('alter table resource_pilot.%I enable row level security',t);
  end loop;
end $$;
revoke all on all tables in schema resource_pilot from public, anon, authenticated, service_role;

-- Called only from trusted server code after authenticating the instructor.
-- Serialize admissions on one settings row. All versions, including failed attempts,
-- count against the small hard cap until an operator reconciles storage.
create function resource_pilot.reserve(actor uuid, title text, bytes integer, digest text,
  rights text, existing uuid default null)
returns resource_pilot.versions language plpgsql security definer set search_path='' as $$
declare v resource_pilot.versions; enabled boolean;
begin
  select intake into enabled from resource_pilot.settings for update;
  if enabled is not true or not exists(
    select from resource_pilot.invited i join public.instructor_profiles p on p.user_id=i.instructor_id
    where i.instructor_id=actor and p.approval_status='approved'
  ) then raise insufficient_privilege; end if;
  if (select count(*) from resource_pilot.versions)>=20 or
     (select count(*) from resource_pilot.versions where declared_by=actor and declared_at>now()-interval '24 hours')>=5
    then raise exception 'Upload quota reached'; end if;
  if existing is null then
    if (select count(*) from resource_pilot.resources where instructor_id=actor)>=5
      then raise exception 'Listing quota reached'; end if;
    insert into resource_pilot.resources(instructor_id,title) values(actor,title) returning id into existing;
  elsif not exists(select from resource_pilot.resources where id=existing and instructor_id=actor)
    then raise insufficient_privilege;
  end if;
  insert into resource_pilot.versions(resource_id,bytes,sha256,declared_by,rights_version)
    values(existing,bytes,digest,actor,rights) returning * into v;
  return v;
end $$;

-- Trusted offline scanner only. Bind the result to the exact reserved bytes.
create function resource_pilot.inspect(vid uuid, digest text, size_bytes integer, engine text, passed boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(
    select from resource_pilot.versions v join storage.objects o
      on o.bucket_id='learning-resource-quarantine' and o.name=v.object_key
    where v.id=vid and v.sha256=digest and v.bytes=size_bytes
      and (o.metadata->>'size')::bigint=v.bytes and o.metadata->>'mimetype'='application/pdf'
  ) then raise exception 'File mismatch'; end if;
  insert into resource_pilot.inspections values(vid,engine,passed,now());
end $$;

-- Human review is independent of automated inspection. No publication or downloads here.
create function resource_pilot.review(vid uuid, decision boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if public.is_growvelt_learning_admin() is not true or not exists(
    select from resource_pilot.versions v join resource_pilot.inspections i on i.version_id=v.id
    join public.instructor_profiles p on p.user_id=v.declared_by
    where v.id=vid and i.clean and v.declared_by<>auth.uid() and p.approval_status='approved'
  ) then raise insufficient_privilege; end if;
  insert into resource_pilot.reviews values(vid,auth.uid(),decision,now());
end $$;
revoke all on all functions in schema resource_pilot from public,anon,authenticated,service_role;
-- Intentionally no exposed RPCs. Enable server adapters only after release review.
commit;
