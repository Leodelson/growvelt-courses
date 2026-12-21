alter table private.learning_session_notices add column email_state text, add column email_checked_at timestamptz;
create function public.record_learning_session_email(p_event uuid,p_state text)
returns void language sql security definer set search_path = '' as $$
  update private.learning_session_notices set email_state=p_state,email_checked_at=clock_timestamp()
  where event_id=p_event and claimed_at is not null
    and p_state in ('usage_failed','quota','render_failed','send_failed','rejected','accepted');
$$;
revoke all on function public.record_learning_session_email(uuid,text) from public, anon, authenticated;
grant execute on function public.record_learning_session_email(uuid,text) to service_role;
create function private.reset_learning_notice_status() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.email_state := null;
  new.email_checked_at := null;
  return new;
end $$;
create trigger reset_learning_notice_status before update of event_id on private.learning_session_notices
for each row execute function private.reset_learning_notice_status();
