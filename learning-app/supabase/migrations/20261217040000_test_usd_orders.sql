-- Isolated sandbox only. Never writes production balances or enrollments.
create table public.learning_test_usd_orders (
  reference text primary key default ('GL-' || upper(replace(gen_random_uuid()::text,'-',''))),
  learner_id uuid not null,
  course_id bigint not null,
  instructor_id uuid not null,
  ngn_kobo bigint not null,
  ngn_per_usd numeric(20,8) not null,
  observed_at timestamptz not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  commercial_terms_version text not null,
  hold_days integer not null check (hold_days between 0 and 365),
  usd_cents bigint not null check (usd_cents >= 200),
  platform_cents bigint not null check (platform_cents between 0 and usd_cents),
  instructor_cents bigint generated always as (usd_cents - platform_cents) stored,
  unique (learner_id, course_id, expires_at),
  check (expires_at > created_at)
);
create table public.learning_test_usd_captures (
  reference text primary key references public.learning_test_usd_orders(reference),
  transaction_id text unique not null check (transaction_id ~ '^[1-9][0-9]*$'),
  paid_at timestamptz not null,
  held_until timestamptz not null,
  instructor_cents bigint not null,
  platform_cents bigint not null
);
alter table public.learning_test_usd_orders enable row level security;
alter table public.learning_test_usd_captures enable row level security;
revoke all on public.learning_test_usd_orders, public.learning_test_usd_captures from public,anon,authenticated,service_role;
grant select on public.learning_test_usd_orders, public.learning_test_usd_captures to service_role;

create table public.learning_test_usd_enrollments (
  learner_id uuid not null,
  course_id bigint not null,
  reference text unique not null references public.learning_test_usd_captures(reference),
  primary key (learner_id,course_id)
);
alter table public.learning_test_usd_enrollments enable row level security;
revoke all on public.learning_test_usd_enrollments from public,anon,authenticated,service_role;
grant select on public.learning_test_usd_enrollments to service_role;

create function public.reserve_learning_test_usd_order(p_learner uuid,p_course bigint,p_cents bigint,p_expiry timestamptz)
returns public.learning_test_usd_orders language plpgsql security definer set search_path='' as $$
declare saved public.learning_test_usd_orders;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_learner::text || ':' || p_course::text, 0));
  if exists(select from public.learning_test_usd_enrollments where learner_id=p_learner and course_id=p_course)
    or exists(select from public.learning_test_usd_orders where learner_id=p_learner and course_id=p_course
      and expires_at>clock_timestamp() and expires_at<>p_expiry) then
    raise exception 'Test enrollment or checkout already exists';
  end if;
  insert into public.learning_test_usd_orders(learner_id,course_id,instructor_id,ngn_kobo,ngn_per_usd,
    observed_at,expires_at,commercial_terms_version,hold_days,usd_cents,platform_cents)
  select q.learner_id,q.course_id,c.instructor_id,q.ngn_kobo,q.ngn_per_usd,q.observed_at,q.expires_at,
    t.version,t.earnings_hold_days,q.usd_cents,q.platform_cents
  from public.learning_test_usd_quotes q
  join public.learning_courses c on c.id=q.course_id
  join public.learning_commercial_terms t on t.version=q.commercial_terms_version
  where q.learner_id=p_learner and q.course_id=p_course and q.usd_cents=p_cents
    and q.expires_at=p_expiry and q.expires_at>clock_timestamp() and q.observed_at<=now()
    and c.status='published' and not c.is_free and not c.is_limited_time_free
    and c.price_currency='NGN' and round(c.price_amount*100)=q.ngn_kobo
    and t.version=public.resolve_learning_commercial_terms_version(c.id,c.instructor_id)
  on conflict(learner_id,course_id,expires_at) do nothing;
  select * into strict saved from public.learning_test_usd_orders
    where learner_id=p_learner and course_id=p_course and expires_at=p_expiry
      and usd_cents=p_cents and expires_at>clock_timestamp();
  return saved;
end;
$$;

create function public.capture_learning_test_usd_order(p_reference text,p_transaction text,p_currency text,
  p_domain text,p_status text,p_cents bigint,p_paid_at timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
declare saved public.learning_test_usd_orders;
begin
  select * into strict saved from public.learning_test_usd_orders where reference=p_reference for update;
  if p_domain is distinct from 'test' or p_status is distinct from 'success'
    or p_currency is distinct from 'USD' or p_cents is distinct from saved.usd_cents
    or p_paid_at is null or p_paid_at < date_trunc('second',saved.created_at)
    or p_paid_at >= saved.expires_at or p_paid_at > clock_timestamp() then
    raise exception 'Test payment does not match order';
  end if;
  insert into public.learning_test_usd_captures
    values(p_reference,p_transaction,p_paid_at,p_paid_at+make_interval(days=>saved.hold_days),
      saved.instructor_cents,saved.platform_cents)
    on conflict(reference) do nothing;
  if found then
    insert into public.learning_test_usd_enrollments values(saved.learner_id,saved.course_id,p_reference);
    return true;
  end if;
  if not exists(select from public.learning_test_usd_captures where reference=p_reference
    and transaction_id=p_transaction and paid_at=p_paid_at) then
    raise exception 'Conflicting payment';
  end if;
  return false;
end;
$$;
revoke all on function public.reserve_learning_test_usd_order(uuid,bigint,bigint,timestamptz),
 public.capture_learning_test_usd_order(text,text,text,text,text,bigint,timestamptz) from public,anon,authenticated;
grant execute on function public.reserve_learning_test_usd_order(uuid,bigint,bigint,timestamptz),
 public.capture_learning_test_usd_order(text,text,text,text,text,bigint,timestamptz) to service_role;
