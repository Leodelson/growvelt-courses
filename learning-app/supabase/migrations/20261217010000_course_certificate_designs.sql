begin;
create schema if not exists private;
create table private.learning_certificate_designs (
 course_id bigint primary key references public.learning_courses(id) on delete cascade,
 owner_id uuid not null,
 design jsonb not null
);
create table private.learning_certificate_editions (
 certificate_id bigint primary key references public.certificates(id) on delete cascade,
 design jsonb not null
);
revoke all on private.learning_certificate_designs, private.learning_certificate_editions from public, anon, authenticated;

create function public.course_certificate_design(p_course_id bigint, p_design jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare img text; raw bytea; field text;
begin
 if auth.uid() is null or not coalesce(public.is_approved_growvelt_instructor(),false)
 or not exists(select 1 from public.learning_courses where id=p_course_id and instructor_id=auth.uid() and status in ('draft','published')) then
   raise exception 'Course owner required' using errcode='42501';
 end if;
 if p_design is not null then
   if jsonb_typeof(p_design)<>'object' or (p_design - array['frame','logo','signature']) <> '{}'::jsonb
     or octet_length(p_design::text)>850000 then raise exception 'Invalid certificate design'; end if;
   for field,img in select * from jsonb_each_text(p_design) loop
     if img is null or left(img,22)<>'data:image/png;base64,' then raise exception 'PNG required'; end if;
     raw:=decode(substr(img,23),'base64');
     if octet_length(raw)<33 or encode(substring(raw from 1 for 16),'hex')<>'89504e470d0a1a0a0000000d49484452'
       or substring(raw from 17 for 8) <> (case when field='frame' then decode('000005dc00000426','hex') else decode('000001e0000000b4','hex') end)
       then raise exception 'Invalid PNG dimensions'; end if;
   end loop;
   insert into private.learning_certificate_designs values(p_course_id,auth.uid(),p_design)
   on conflict(course_id) do update set owner_id=excluded.owner_id, design=excluded.design;
 end if;
 return coalesce((select design from private.learning_certificate_designs where course_id=p_course_id and owner_id=auth.uid()),'{}'::jsonb);
end $$;
revoke all on function public.course_certificate_design(bigint,jsonb) from public,anon;
grant execute on function public.course_certificate_design(bigint,jsonb) to authenticated;

create function private.freeze_learning_certificate_design() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into private.learning_certificate_editions
 select new.id,coalesce(d.design,'{}'::jsonb) from public.learning_courses c
 left join private.learning_certificate_designs d on d.course_id=c.id and d.owner_id=c.instructor_id where c.id=new.course_id;
 return new;
end $$;
create trigger freeze_learning_certificate_design after insert on public.certificates
for each row execute function private.freeze_learning_certificate_design();

create function public.own_certificate_design(p_code text) returns jsonb
language sql stable security definer set search_path='' as $$
 select e.design from private.learning_certificate_editions e join public.certificates c on c.id=e.certificate_id
 where c.learner_id=auth.uid() and c.certificate_code=p_code;
$$;
revoke all on function public.own_certificate_design(text) from public,anon;
grant execute on function public.own_certificate_design(text) to authenticated;

create function private.issue_completed_course_certificate() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid()=new.learner_id and not exists(select 1 from public.certificates where learner_id=new.learner_id and course_id=new.course_id) then
   perform public.issue_own_learning_certificate(new.course_id);
 end if;
 return new;
exception when others then
 -- Certificate issuance must never undo course progress. The existing claim action can retry.
 raise warning 'Automatic certificate issuance deferred (%)',sqlstate;
 return new;
end $$;
create constraint trigger issue_completed_course_certificate after insert or update on public.enrollments
deferrable initially deferred for each row when (new.status='completed' and new.completed_at is not null)
execute function private.issue_completed_course_certificate();
notify pgrst, 'reload schema';
commit;
