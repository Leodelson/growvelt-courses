begin;
-- Run inside a transaction after the migration. Never persist test changes.
do $$
declare c record; result jsonb;
begin
 if has_function_privilege('anon','public.course_certificate_design(bigint,jsonb)','execute') then raise exception 'anonymous access'; end if;
 if has_table_privilege('authenticated','private.learning_certificate_editions','select') then raise exception 'private access'; end if;
 select id,instructor_id into strict c from public.learning_courses where status='published' and instructor_id is not null limit 1;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin
   perform public.course_certificate_design(c.id,'{}'::jsonb);
   raise exception 'wrong owner accepted';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claim.sub',c.instructor_id::text,true);
 result:=public.course_certificate_design(c.id,'{}'::jsonb);
 if result is distinct from '{}'::jsonb then raise exception 'default failed'; end if;
 perform public.course_certificate_design(c.id,'{"accent":"forest"}');
 perform public.course_certificate_design(c.id,'{"accent":"forest"}');
 if (select count(*) from private.learning_certificate_artwork where course_id=c.id and design='{"accent":"forest"}'::jsonb)<>1 then raise exception 'Duplicate artwork'; end if;
 begin
   perform public.course_certificate_design(c.id,'{"logo":"https://example.org"}'::jsonb);
   raise exception 'remote file accepted';
 exception when others then if sqlerrm <> 'PNG required' then raise; end if;
 end;
end $$;
rollback;
