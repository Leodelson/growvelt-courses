create function pilot.destination_gate(seller uuid) returns text language plpgsql security invoker set search_path = pg_catalog as $$
declare destination pilot.clearance%rowtype;
begin
  -- Do not infer residence from bank country or from buyer currency.
  select * into destination from pilot.clearance where instructor_id=seller for share;
  if not found or destination.state is distinct from 'verified'
     or (destination.expires_at is not null and destination.expires_at <= clock_timestamp())
     then return 'review'; end if;
  if destination.residence is distinct from 'NG' or destination.bank_country is distinct from 'NG'
     or destination.payout_currency is distinct from 'NGN' then return 'unsupported'; end if;
  perform 1 from public.learning_instructor_payout_profiles
    where id=destination.profile_id and instructor_id=seller and provider='paystack'
      and provider_domain='live' and currency='NGN' and status='active'
      and disabled_at is null and recipient_code ~ '^RCP_[A-Za-z0-9]+$' for share;
  if not found then return 'review'; end if;
  return 'eligible';
end $$;
revoke all on function pilot.destination_gate(uuid) from public;

-- In-memory prototype only. This is an additional restriction after ordinary
-- authentication, ownership, product validation and entitlement checks.
-- The caller must use the same transaction for the decision and reservation.
create function pilot.sale_gate(kind text, item bigint, operation text)
returns text language plpgsql security invoker set search_path = pg_catalog as $$
declare
  seller uuid;
  free_item boolean;
  valid_price boolean;
begin
  case kind
    when 'course' then
      select instructor_id, is_free and coalesce(price_amount,0)=0,
        not is_free and price_amount > 0 and price_currency='NGN'
        into seller,free_item,valid_price from public.learning_courses where id=item for share;
    when 'resource' then
      select owner_id, naira=0, naira>=100 into seller,free_item,valid_price
        from pilot.resources where id=item for share;
    when 'subscription' then
      select instructor_id,false,amount_minor>0 and currency='NGN'
        into seller,free_item,valid_price from public.learning_subscription_plans where id=item for share;
    else return 'invalid';
  end case;
  if seller is null then return 'invalid'; end if;
  if operation in ('draft','existing_access') then return 'unchanged'; end if;
  if operation is null or operation not in ('publish','checkout') then return 'invalid'; end if;
  if free_item then return 'unchanged'; end if;
  if valid_price is not true then return 'invalid'; end if;

  return pilot.destination_gate(seller);
end $$;
revoke all on function pilot.sale_gate(text,bigint,text) from public;
