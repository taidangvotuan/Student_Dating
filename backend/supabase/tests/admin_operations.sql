-- Disposable test fixtures. No production identities or retained test data.
begin;
set local plpgsql.check_asserts=on;
do $$
declare
 first_id uuid:=gen_random_uuid(); second_id uuid:=gen_random_uuid(); staff_id uuid:=gen_random_uuid();
 first_email text:=first_id::text||'@uit.edu.vn'; second_email text:=second_id::text||'@uit.edu.vn'; staff_email text:=staff_id::text||'@uit.edu.vn';
 first_number text:=substr(replace(first_id::text,'-',''),1,20); second_number text:=substr(replace(second_id::text,'-',''),1,20);
 metadata jsonb:=jsonb_build_object('fullname','Synthetic Admin Test','birthdate','2000-01-01');
 match_id uuid; conversation_id uuid; message_id uuid; v_report_id uuid; relation_name text; api_role text; operation text;
begin
 foreach relation_name in array array['audit_events','activity_events','interest_groups','interest_classifications','application_settings','semesters','report_assignments','report_snapshots','account_sanctions'] loop
  assert (select relrowsecurity from pg_class where oid=to_regclass('student_private.'||relation_name));
  foreach api_role in array array['anon','authenticated'] loop
   foreach operation in array array['SELECT','INSERT','UPDATE','DELETE'] loop
    assert not has_table_privilege(api_role,'student_private.'||relation_name,operation),format('%s may not %s %s',api_role,operation,relation_name);
   end loop;
  end loop;
 end loop;
 update student_private.pilot_settings set signups_open=true where singleton;
 insert into student_private.student_roster(student_number,email,full_name,birth_date,faculty,class_name,cohort)
 values(first_number,first_email,'Synthetic A','2000-01-01','CS','CS01','2022'),(second_number,second_email,'Synthetic B','2000-01-01','CS','CS01','2022');
 insert into student_private.pilot_invitations(email) values(staff_email);
 insert into auth.users(id,email,raw_user_meta_data,email_confirmed_at)
 values(first_id,first_email,metadata,now()),(second_id,second_email,metadata,now()),(staff_id,staff_email,metadata,now());
 insert into student_private.student_identities(student_id,student_number) values(first_id,first_number),(second_id,second_number);
 assert (select count(*)=1 from student_private.activity_events where student_id=first_id and kind='REGISTERED' and faculty='CS'), 'Registration records trusted cohort dimensions before profile initialization.';
 assert (select count(*)=1 from student_private.activity_events where student_id=first_id and kind='VERIFIED'), 'Verified identity event retained.';
 insert into public.interactions(actor_id,target_id,kind) values(first_id,second_id,'THICH');
 delete from public.interactions where actor_id=first_id and target_id=second_id;
 assert (select count(*)=1 from student_private.activity_events where student_id=first_id and kind='LIKE'), 'Removing current likes must not erase history.';
 insert into public.matches(student_a_id,student_b_id) values(least(first_id,second_id),greatest(first_id,second_id)) returning id into match_id;
 update public.matches set status='DA_HUY' where id=match_id;
 update public.matches set status='DA_GHEP_DOI' where id=match_id;
 assert (select count(*)=2 and count(distinct(resource_id,occurrence_key))=1 from student_private.activity_events where resource_id=match_id::text and kind='REMATCH'), 'A reconnection contributes two participant dimensions but only one pair event.';
 insert into public.conversations(match_id) values(match_id) returning id into conversation_id;
 insert into public.messages(conversation_id,sender_id,body) values(conversation_id,second_id,'Evidence before recall') returning id into message_id;
 insert into public.reports(reporter_id,reported_student_id,reason_category,context_fingerprint) values(first_id,second_id,'SPAM','synthetic-'||message_id::text) returning id into v_report_id;
 insert into student_private.report_snapshots(report_id,content) values(v_report_id,jsonb_build_object('message',jsonb_build_object('id',message_id,'body','Evidence before recall')));
 update public.messages set body=null,status='DA_XOA',deleted_at=now() where id=message_id;
 assert (select content#>>'{message,body}'='Evidence before recall' from student_private.report_snapshots s where s.report_id=v_report_id), 'Recall must preserve submitted snapshot.';
 begin
  update student_private.report_snapshots s set content='{}' where s.report_id=v_report_id;
  raise exception 'Evidence snapshot must reject mutations';
 exception when insufficient_privilege then null; end;
 insert into student_private.audit_events(actor_id,subject_id,action) values(staff_id,second_id,'TEST_REVIEW');
 begin
  delete from student_private.audit_events where subject_id=second_id;
  raise exception 'Audit history must reject deletion';
 exception when insufficient_privilege then null; end;
 begin
  delete from student_private.activity_events where student_id=first_id;
  raise exception 'Activity history must reject deletion';
 exception when insufficient_privilege then null; end;
 begin
  insert into student_private.account_sanctions(student_id,actor_id,action,reason,ends_at) values(second_id,staff_id,'SUSPEND','Test',now()-interval '1 second');
  raise exception 'Suspension must have a future expiration';
 exception when check_violation then null; end;
 insert into student_private.account_sanctions(student_id,actor_id,action,reason,ends_at) values(second_id,staff_id,'SUSPEND','Test',now()+interval '1 hour');
 assert (select count(*)=1 from student_private.activity_events where student_id=second_id and kind='SUSPEND');
end;
$$;
select 'Admin permissions, immutable evidence/audit/activity and analytics event checks passed' result;
rollback;
