begin;
-- Share immutable versions within each course. Keep the original columns empty for compatibility.
create table private.learning_certificate_artwork (
 id bigint generated always as identity primary key,
 course_id bigint not null,
 design jsonb not null,
 fingerprint bytea not null,
 unique(course_id,fingerprint)
);
revoke all on private.learning_certificate_artwork from public, anon, authenticated;
alter table private.learning_certificate_designs add column artwork_id bigint references private.learning_certificate_artwork;
alter table private.learning_certificate_editions add column artwork_id bigint references private.learning_certificate_artwork;
create index certificate_edition_art_idx on private.learning_certificate_editions(artwork_id);
insert into private.learning_certificate_artwork(course_id,design,fingerprint)
 select course_id,design,sha256(convert_to(design::text,'UTF8')) from private.learning_certificate_designs
 union select c.course_id,e.design,sha256(convert_to(e.design::text,'UTF8')) from private.learning_certificate_editions e join public.certificates c on c.id=e.certificate_id;
update private.learning_certificate_designs d set artwork_id=a.id,design='{}' from private.learning_certificate_artwork a where a.course_id=d.course_id and a.design=d.design;
update private.learning_certificate_editions e set artwork_id=a.id,design='{}' from public.certificates c join private.learning_certificate_artwork a on a.course_id=c.course_id where c.id=e.certificate_id and a.design=e.design;
alter table private.learning_certificate_designs alter column artwork_id set not null;

create or replace function public.course_certificate_design(p_course_id bigint, p_design jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare img text; raw bytea; field text;
previous_id bigint; new_id bigint;
begin
 if auth.uid() is null or not coalesce(public.is_approved_growvelt_instructor(),false)
 or not exists(select 1 from public.learning_courses where id=p_course_id and instructor_id=auth.uid() and status in ('draft','published')) then
   raise exception 'Course owner required' using errcode='42501';
 end if;
 if p_design is not null then
   if jsonb_typeof(p_design)<>'object' or (p_design - array['frame','logo','signature','artwork','accent']) <> '{}'::jsonb
     or octet_length(p_design::text)>850000 then raise exception 'Invalid certificate design'; end if;
   if p_design ? 'artwork' and p_design ? 'frame' then raise exception 'Choose one layout'; end if;
   if p_design ? 'accent' and coalesce(p_design->>'accent','') not in ('violet','navy','forest','wine','charcoal') then raise exception 'Invalid accent'; end if;
   for field,img in select * from jsonb_each_text(p_design - 'accent') loop
     if img is null or left(img,22)<>'data:image/png;base64,' then raise exception 'PNG required'; end if;
     raw:=decode(substr(img,23),'base64');
     if octet_length(raw)<33 or encode(substring(raw from 1 for 16),'hex')<>'89504e470d0a1a0a0000000d49484452'
       or substring(raw from 17 for 8) <> (case when field in ('artwork','frame') then decode('000005dc00000426','hex') else decode('000001e0000000b4','hex') end)
       then raise exception 'Invalid PNG dimensions'; end if;
   end loop;
   select artwork_id into previous_id from private.learning_certificate_designs where course_id=p_course_id for update;
   insert into private.learning_certificate_artwork(course_id,design,fingerprint) values(p_course_id,p_design,sha256(convert_to(p_design::text,'UTF8')))
   on conflict(course_id,fingerprint) do nothing returning id into new_id;
   if new_id is null then
     select id into strict new_id from private.learning_certificate_artwork where course_id=p_course_id and fingerprint=sha256(convert_to(p_design::text,'UTF8')) and design=p_design;
   end if;
   insert into private.learning_certificate_designs(course_id,owner_id,design,artwork_id) values(p_course_id,auth.uid(),'{}',new_id)
   on conflict(course_id) do update set owner_id=excluded.owner_id,artwork_id=excluded.artwork_id;
   if previous_id is distinct from new_id then
     delete from private.learning_certificate_artwork a where a.id=previous_id and not exists(select 1 from private.learning_certificate_editions e where e.artwork_id=a.id);
   end if;
 end if;
 return coalesce((select a.design from private.learning_certificate_designs d join private.learning_certificate_artwork a on a.id=d.artwork_id where d.course_id=p_course_id and d.owner_id=auth.uid()),'{}'::jsonb);
end $$;

create or replace function private.freeze_learning_certificate_design() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into private.learning_certificate_editions(certificate_id,design,artwork_id)
 select new.id,'{}',d.artwork_id from public.learning_courses c
 left join private.learning_certificate_designs d on d.course_id=c.id and d.owner_id=c.instructor_id where c.id=new.course_id;
 return new;
end $$;
create or replace function public.own_certificate_design(p_code text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(a.design,e.design) from private.learning_certificate_editions e join public.certificates c on c.id=e.certificate_id
 left join private.learning_certificate_artwork a on a.id=e.artwork_id
 where c.learner_id=auth.uid() and c.certificate_code=p_code;
$$;
commit;
