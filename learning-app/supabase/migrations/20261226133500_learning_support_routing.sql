create schema if not exists learning_support_private;
revoke all on schema learning_support_private from public, anon, authenticated;
create table learning_support_private.staff (email_hash text primary key, display_name text not null);
insert into learning_support_private.staff values
('0b0752e8b2e7b2318fe4907acb34de6f3c64937e1598d18a8d93e9f1ec9f2263','Growvelt Admin'),
('690ee15a8f8c8b394e1c02398a6c7eb0927b20f778fb7bf345f34dbba176b7fe','Ndu Leonard'),
('dcd7d2621aa17b8ed7d93e9613ac2908e5904958807a6c5b2aabc26388dd7e00','Queen'),
('beb685ab5b5dd02bba4ebcc722ad75f9309a155b46aeebd8809257975db2ca8c','Leo'),
('eead7cf959324f2abed351c00d9797edc35089ee67467f9275c07ec33de107ab','Joy'),
('4977f8e57562a6493f9c9be06e84ddf394209f996049a8bb46abe22712f1cb5d','Odinakachi');
create view learning_support_private.agents as
select u.id,s.display_name from auth.users u join learning_support_private.staff s
on s.email_hash=encode(sha256(convert_to(lower(u.email),'UTF8')),'hex')
where u.email_confirmed_at is not null and u.deleted_at is null
and (u.banned_until is null or u.banned_until<now());
create function public.learning_support_staff() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.is_growvelt_learning_admin(),false) or exists(select from learning_support_private.agents where id=auth.uid())
$$;
create function public.learning_support_agents() returns table(id uuid, display_name text) language sql stable security definer set search_path='' as $$
 select * from learning_support_private.agents where public.learning_support_staff()
$$;
alter table public.learning_support_conversations add column transfer_target uuid references auth.users(id) on delete set null;
create policy "Learning support staff read cases" on public.learning_support_conversations for select to authenticated using ((select public.learning_support_staff()));
create policy "Learning support staff read messages" on public.learning_support_messages for select to authenticated using ((select public.learning_support_staff()));
create function public.route_learning_support(p_case uuid,p_target uuid default null) returns void language plpgsql security definer set search_path='' as $$
declare c public.learning_support_conversations; me uuid:=auth.uid();
begin
 if me is null or not public.learning_support_staff() then raise insufficient_privilege; end if;
 select * into c from public.learning_support_conversations where id=p_case for update;
 if not found or c.status='resolved' or c.user_id=me then raise insufficient_privilege; end if;
 if p_target is null then
   if c.assigned_admin_id is not null or (c.transfer_target is not null and c.transfer_target<>me) then raise insufficient_privilege; end if;
   update public.learning_support_conversations set assigned_admin_id=me,transfer_target=null,updated_at=now() where id=p_case;
 else
   if c.assigned_admin_id is distinct from me or p_target in (me,c.user_id) or not exists(select from learning_support_private.agents where id=p_target) then raise insufficient_privilege; end if;
   update public.learning_support_conversations set assigned_admin_id=null,transfer_target=p_target,updated_at=now() where id=p_case;
 end if;
end;
$$;
revoke all on function public.learning_support_staff(), public.learning_support_agents(), public.route_learning_support(uuid,uuid) from public,anon;
grant execute on function public.learning_support_staff(), public.learning_support_agents(), public.route_learning_support(uuid,uuid) to authenticated;

create or replace function public.post_learning_support_message(p_conversation_id uuid,p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_owner uuid; v_is_admin boolean; v_id uuid;
begin
  if v_user is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_message,''))) not between 1 and 5000 then
    raise exception 'Invalid message' using errcode = '22023';
  end if;
  select user_id into v_owner from public.learning_support_conversations
    where id = p_conversation_id for update;
  if v_owner is null then raise exception 'Support case not found' using errcode = '42501'; end if;
  v_is_admin := v_owner <> v_user and public.learning_support_staff();
  if v_is_admin and not exists(select from public.learning_support_conversations where id=p_conversation_id and assigned_admin_id=v_user and status<>'resolved') then raise insufficient_privilege; end if;
  if v_owner <> v_user and not v_is_admin then raise exception 'Not authorized' using errcode = '42501'; end if;
  if (select count(*) from public.learning_support_messages
      where conversation_id = p_conversation_id and sender_user_id = v_user
        and created_at > now() - interval '1 minute') >= 5 then
    raise exception 'Please wait before sending another message' using errcode = '22023';
  end if;
  insert into public.learning_support_messages(conversation_id,sender_user_id,sender_role,body)
    values (p_conversation_id,v_user,case when v_is_admin then 'support' else 'customer' end,btrim(p_message))
    returning id into v_id;
  update public.learning_support_conversations set
    status = case when v_is_admin then 'waiting' else 'open' end,
    assigned_admin_id = case when v_is_admin then v_user else assigned_admin_id end,
    updated_at = now(), last_message_at = now()
    where id = p_conversation_id;
  if v_is_admin and v_owner <> v_user then
    insert into public.learning_notifications(user_id,kind,title,body,href,source_key)
      values (v_owner,'support','Support replied to your request',left(btrim(p_message),180),
        '/dashboard/support/' || p_conversation_id::text,'support:' || v_id::text);
  end if;
  return v_id;
end;
$$;
revoke all on function public.post_learning_support_message(uuid,text) from public, anon;
grant execute on function public.post_learning_support_message(uuid,text) to authenticated;

create or replace function public.resolve_learning_support_case(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.learning_support_staff() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  update public.learning_support_conversations
    set status = 'resolved', updated_at = now(), assigned_admin_id = auth.uid() where id=p_conversation_id and assigned_admin_id=auth.uid() and status<>'resolved';
  if not found then raise exception 'Support case not found' using errcode = '22023'; end if;
end;
$$;
revoke all on function public.resolve_learning_support_case(uuid) from public, anon;
grant execute on function public.resolve_learning_support_case(uuid) to authenticated;
