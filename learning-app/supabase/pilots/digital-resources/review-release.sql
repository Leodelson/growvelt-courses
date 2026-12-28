begin;
-- Call the existing reviewer checks and publish in one transaction. No backfill.
create or replace function public.resource_release_action(principal uuid, operation text, payload jsonb, checkout_enabled boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  response jsonb;
  item resource_pilot.listings;
  recipient text;
begin
  if operation not in ('submit','approve','reject') then raise insufficient_privilege; end if;
  response:=public.resource_market(principal,operation,payload,'live',true);
  select * into strict item from resource_pilot.listings where id=(payload->>'id')::uuid for update;
  if operation='approve' then
    if item.naira>0 and (checkout_enabled is not true or
        not exists(select from resource_pilot.market where channel='live' and selling and public_catalog) or
        not exists(select from public.learning_instructor_payout_profiles where instructor_id=item.owner_id
          and status='active' and currency='NGN' and provider='paystack' and provider_domain='live' and recipient_code is not null))
      then raise exception 'Seller or checkout unavailable' using errcode='P7101'; end if;
    update resource_pilot.listings l set published_at=now(),revision=revision+1
      where l.id=item.id and l.published_at is null and l.revision=(payload->>'revision')::integer
        and exists(select from resource_pilot.available a
          join resource_pilot.distribution d on d.version_id=a.version_id and d.channel='live'
          join resource_pilot.versions v on v.id=a.version_id
          join storage.objects o on o.name=v.object_key and o.bucket_id='learning-resource-quarantine'
          where a.id=l.id and a.version_id=l.version_id and (o.metadata->>'size')::bigint=v.bytes
            and o.metadata->>'mimetype'='application/pdf');
    if not found then raise insufficient_privilege; end if;
    insert into resource_pilot.activity(actor,action,item) values(principal,'publish',item.id);
  end if;
  if operation<>'submit' then
    select email into recipient from auth.users where id=item.owner_id and email_confirmed_at is not null;
  end if;
  return response || jsonb_build_object('notice',jsonb_build_object('version',item.version_id,
    'title',item.title,'kind',item.kind,'naira',item.naira,'recipient',recipient));
end $$;
revoke all on function public.resource_release_action(uuid,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.resource_release_action(uuid,text,jsonb,boolean) to service_role;
notify pgrst,'reload schema';
commit;
