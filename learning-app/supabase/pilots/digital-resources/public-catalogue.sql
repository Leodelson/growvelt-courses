begin;
create or replace function public.resource_public_catalogue()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(t),'[]'::jsonb) from (
    select a.id,a.title,a.summary,a.kind,a.naira
    from resource_pilot.available a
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
