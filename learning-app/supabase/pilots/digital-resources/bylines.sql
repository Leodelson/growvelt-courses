begin;
-- Decorate only rows already authorized by the public or personal library.
create function public.resource_catalogue_with_authors(principal uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; items jsonb;
begin
  if principal is null then
    result:=jsonb_build_object('catalogue',public.resource_public_catalogue());
  else
    result:=public.resource_library_action(principal,'list','{}');
  end if;
  select coalesce(jsonb_agg(e.item || jsonb_build_object('instructorName',
    case when p.full_name not like '%@%' then nullif(btrim(p.full_name),'') end)
    order by e.ord),'[]'::jsonb) into items
  from jsonb_array_elements(result->'catalogue') with ordinality as e(item,ord)
  join resource_pilot.listings l on l.id=(e.item->>'id')::uuid
  left join public.profiles p on p.id=l.owner_id;
  return jsonb_set(result,'{catalogue}',items);
end $$;
revoke all on function public.resource_catalogue_with_authors(uuid) from public,anon,authenticated;
grant execute on function public.resource_catalogue_with_authors(uuid) to service_role;
notify pgrst,'reload schema';
commit;
