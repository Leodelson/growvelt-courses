begin;
alter table resource_pilot.listings add column if not exists cover text
  check(cover is null or (length(cover)<=32768 and cover like '/9j/%'));

-- Preserve the existing owner/revision checks and decorate only authorized results.
create or replace function public.resource_cover_action(principal uuid,operation text,payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; section text; rows_with_covers jsonb;
begin
  if operation is null or operation not in ('save','list') then raise insufficient_privilege; end if;
  result:=public.resource_market(principal,operation,payload-'cover','live',true);
  if operation='save' then
    if payload ? 'cover' then
      update resource_pilot.listings set cover=nullif(payload->>'cover','')
        where id=(result->>'id')::uuid and owner_id=principal and version_id is null;
      if not found then raise insufficient_privilege; end if;
    end if;
  else
    foreach section in array array['catalogue','studio'] loop
      select coalesce(jsonb_agg(case when l.cover is null then e.item else
        e.item || jsonb_build_object('cover',l.cover) end order by e.ord),'[]'::jsonb)
      into rows_with_covers
      from jsonb_array_elements(result->section) with ordinality as e(item,ord)
      left join resource_pilot.listings l on l.id=(e.item->>'id')::uuid;
      result:=jsonb_set(result,array[section],rows_with_covers);
    end loop;
  end if;
  return result;
end $$;
revoke all on function public.resource_cover_action(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.resource_cover_action(uuid,text,jsonb) to service_role;

create or replace function public.resource_public_catalogue()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t),'[]'::jsonb) from (
    select a.id,a.title,a.summary,a.kind,a.naira,l.cover
    from resource_pilot.available a join resource_pilot.listings l on l.id=a.id
    join resource_pilot.distribution d on d.version_id=a.version_id and d.channel='live'
    join resource_pilot.market m on m.channel=d.channel and m.public_catalog
    where a.published_at is not null and (a.naira=0 or m.selling)
    and exists(select from resource_pilot.settings where intake)
    order by a.published_at desc,a.id limit 20
  ) t
$$;
revoke all on function public.resource_public_catalogue() from public,anon,authenticated;
grant execute on function public.resource_public_catalogue() to service_role;
notify pgrst,'reload schema';
commit;
