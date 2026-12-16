-- Only the admin endpoint can read these aggregate delivery checks.
create or replace function public.learning_email_availability()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'accountAvailable', exists (
      select 1 from public.learning_email_center_budget_policy
      where singleton and approved_until > now() and daily_limit > 0 and monthly_limit > 0
    ),
    'instructorOptIn', exists (
      select 1 from public.instructor_profiles i
      join public.learning_email_preferences p on p.user_id=i.user_id
      join public.profiles pr on pr.id=i.user_id
      join auth.users u on u.id=i.user_id
      where i.approval_status='approved' and p.marketing_opt_in is true
      and u.email_confirmed_at is not null and u.email is not null
    )
  )
$$;
revoke all on function public.learning_email_availability() from public, anon, authenticated;
grant execute on function public.learning_email_availability() to service_role;
