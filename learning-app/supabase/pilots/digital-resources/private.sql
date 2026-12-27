-- Private release only. Apply after foundation, publishing and library, never with integration.sql.
begin;
create table resource_pilot.testers (id uuid primary key references auth.users(id));
create table resource_pilot.activity (
 id bigint generated always as identity primary key, actor uuid not null,
 action text not null, item uuid, occurred_at timestamptz not null default now()
);
create index on resource_pilot.activity(actor,occurred_at);
alter table resource_pilot.testers enable row level security;
alter table resource_pilot.activity enable row level security;
revoke all on resource_pilot.testers,resource_pilot.activity from public,anon,authenticated,service_role;

-- Only the server can select a principal, after getUser() and the private pilot allowlist.
create function public.learning_resource_private(principal uuid, operation text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  lid uuid:=(payload->>'id')::uuid;
  result jsonb; active boolean; instructor boolean; reviewer boolean;
  rec resource_pilot.listings; v resource_pilot.versions;
begin
  if principal is null or not exists(select from resource_pilot.testers t join auth.users u on t.id=u.id where t.id=principal and u.email_confirmed_at is not null)
    then raise insufficient_privilege; end if;
  perform set_config('request.jwt.claim.sub',principal::text,true);
  if auth.uid() is distinct from principal then raise insufficient_privilege; end if;
  select exists(select from resource_pilot.invited i join public.instructor_profiles p on p.user_id=i.instructor_id
    where i.instructor_id=principal and p.approval_status='approved') into instructor;
  reviewer:=public.is_growvelt_learning_admin() is true;
  if operation='list' then
    select intake into active from resource_pilot.settings;
    select jsonb_build_object('active',active,'instructor',instructor,'reviewer',reviewer,
      'catalogue',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'title',a.title,'summary',a.summary,'kind',a.kind,
       'naira',a.naira,'owned',m.id is not null,'published',a.published_at is not null,'mine',l.owner_id=principal) order by a.title)
       from resource_pilot.available a join resource_pilot.listings l on l.id=a.id
       left join resource_pilot.my_resources m on m.id=a.id
       where a.published_at is not null or m.id is not null),'[]'),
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
       where (instructor and l.owner_id=principal) or (reviewer and i.clean and r.version_id is null)),'[]')) into result;
    return result;
  end if;
  select intake into active from resource_pilot.settings for update;
  if active is not true and operation not in ('download','block') then raise insufficient_privilege; end if;
  if (select count(*) from resource_pilot.activity where actor=principal and occurred_at>now()-interval '1 hour')>=60
    then raise exception 'Pilot rate limit'; end if;
  if operation in ('download','review_file') and
    (select count(*) from resource_pilot.activity where action in ('download','review_file') and occurred_at>now()-interval '30 days')>=100
    then raise exception 'Pilot link limit'; end if;
  insert into resource_pilot.activity(actor,action,item) values(principal,operation,lid);
  select * into rec from resource_pilot.listings where id=lid;
  select * into v from resource_pilot.versions where id=rec.version_id;
  if operation='save' then
    if jsonb_typeof(payload->'naira') is distinct from 'number' then raise insufficient_privilege; end if;
    rec:=resource_pilot.change_listing('save',lid,(payload->>'revision')::integer,payload);
    return jsonb_build_object('id',rec.id);
  elsif operation='submit' then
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
    return jsonb_build_object('key',v.object_key);
  -- Only the exact previously scanned two-page sample can reuse its inspection.
  elsif operation='sample_receipt' and instructor and rec.owner_id=principal
    and v.sha256='cdc4c4dc3bf6cf3cc88bf25c2dcbc3afc7e6b01dac470d402d19345062cf4ad2'
    and v.bytes=2926 then
    perform resource_pilot.inspect(v.id,v.sha256,v.bytes,'ClamAV 1.5.5 daily 28222 + pypdf 6.21.4 (sample)',true);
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
    if operation='publish' and rec.naira<>0 then raise insufficient_privilege; end if;
    if operation='publish' and not exists(select from resource_pilot.delivery where version_id=v.id and not disabled)
      then raise insufficient_privilege; end if;
    perform resource_pilot.change_listing(operation,lid,(payload->>'revision')::integer,'{}',v.sha256,v.bytes);
  elsif operation='claim' then
    perform resource_pilot.claim_free(lid);
  elsif operation='download' and exists(select from resource_pilot.my_resources where id=lid) then
    return jsonb_build_object('key',v.object_key,'digest',v.sha256,'bytes',v.bytes);
  else raise insufficient_privilege;
  end if;
  return '{"ok":true}';
end $$;
revoke all on function public.learning_resource_private from public,anon,authenticated;
grant execute on function public.learning_resource_private to service_role;
commit;
