-- Staged only. No automatic migration. Provision reviewed records before activation.
create schema growvelt_eligibility;
revoke all on schema growvelt_eligibility from public, anon, authenticated, service_role;
create table growvelt_eligibility.clearance (
  instructor_id uuid primary key references public.profiles(id),
  profile_id bigint not null references public.learning_instructor_payout_profiles(id),
  state text not null check(state in ('verified','suspended','pending')),
  residence text not null, bank_country text not null, payout_currency text not null,
  reviewed_at timestamptz not null default now(), expires_at timestamptz not null,
  evidence_ref text not null check(length(trim(evidence_ref))>0),
  reviewed_by uuid not null references public.profiles(id),
  check (reviewed_by<>instructor_id and expires_at>reviewed_at)
);
alter table growvelt_eligibility.clearance enable row level security;
revoke all on growvelt_eligibility.clearance from public, anon, authenticated, service_role;

create function growvelt_eligibility.require_seller(seller uuid) returns void
language plpgsql security definer set search_path='' as $gate$
begin
  perform 1 from growvelt_eligibility.clearance c
  join public.learning_instructor_payout_profiles p on p.id=c.profile_id and p.instructor_id=c.instructor_id
  join public.instructor_profiles i on i.user_id=c.instructor_id and i.approval_status='approved'
  join public.account_capabilities a on a.user_id=i.user_id and a.capability='instructor' and a.status='active'
  where c.instructor_id=seller and c.state='verified' and c.reviewed_at<=clock_timestamp()
    and c.expires_at>clock_timestamp() and c.residence='NG' and c.bank_country='NG'
    and c.payout_currency='NGN' and p.currency='NGN' and p.provider='paystack'
    and p.provider_domain='live' and p.status='active' and p.disabled_at is null
    and p.recipient_code ~ '^RCP_[A-Za-z0-9]+$' for share of c,p,i,a;
  if not found then raise exception 'Paid sales unavailable' using errcode='P7301'; end if;
end $gate$;
revoke all on function growvelt_eligibility.require_seller(uuid) from public, anon, authenticated, service_role;
