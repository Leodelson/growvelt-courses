-- One replaceable preview per learner and course. These are never payment orders.
create table public.learning_test_usd_quotes (
  learner_id uuid not null references auth.users(id) on delete cascade,
  course_id bigint not null references public.learning_courses(id) on delete cascade,
  ngn_kobo bigint not null check (ngn_kobo > 0),
  usd_cents bigint not null check (usd_cents >= 200),
  commercial_terms_version text not null references public.learning_commercial_terms(version),
  platform_cents bigint not null check (platform_cents between 0 and usd_cents),
  instructor_cents bigint generated always as (usd_cents - platform_cents) stored,
  ngn_per_usd numeric(20,8) not null check (ngn_per_usd > 0),
  observed_at timestamptz not null,
  expires_at timestamptz not null,
  primary key (learner_id, course_id),
  check (observed_at < expires_at),
  check (usd_cents = round(ngn_kobo::numeric / ngn_per_usd))
);
alter table public.learning_test_usd_quotes enable row level security;
revoke all on public.learning_test_usd_quotes from public, anon, authenticated;
grant select, insert, update on public.learning_test_usd_quotes to service_role;

-- Preview only. No balance, ledger or payment records are created.
create function public.price_learning_test_usd_quote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select t.version, round(new.usd_cents::numeric * t.commission_basis_points / 10000)
    into strict new.commercial_terms_version, new.platform_cents
    from public.learning_courses c
    join public.learning_commercial_terms t
      on t.version = public.resolve_learning_commercial_terms_version(c.id, c.instructor_id)
    where c.id = new.course_id and c.price_currency = 'NGN'
      and round(c.price_amount * 100) = new.ngn_kobo and c.status = 'published'
      and not c.is_free and not c.is_limited_time_free and t.active;
  return new;
end;
$$;
revoke all on function public.price_learning_test_usd_quote() from public, anon, authenticated;
create trigger price_learning_test_usd_quote before insert or update on public.learning_test_usd_quotes
for each row execute function public.price_learning_test_usd_quote();
