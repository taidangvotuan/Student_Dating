begin;
set local plpgsql.check_asserts=on;
do $$
declare
 violated_constraint text;
begin
 assert (select count(*)=2 from public.students where id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002')), 'Upgrade must preserve account IDs';
 assert (select count(*)=2 from student_private.profile_revisions where student_id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002') and status='PENDING' and bio='Legacy content awaiting review'), 'Legacy bios must become pending drafts';
 assert not student_private.is_pilot_member('91000000-0000-4000-8000-000000000001'), 'Legacy invitation alone must not certify a student identity';
 assert not exists(select 1 from student_private.student_identities where student_id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002')), 'Legacy card approval must not certify a roster identity';
 assert to_regclass('public.verifications') is null, 'Legacy card rows must be removed with their table';
 assert to_regtype('public."VerificationStatus"') is null, 'Legacy card status type must be removed';
 assert to_regclass('student_private.profile_locations') is null, 'Legacy coordinates must be removed with their table';
 assert not exists (
   select 1 from pg_attribute where attrelid='public.search_preferences'::regclass
     and attname='max_distance_km' and not attisdropped
 ), 'Legacy GPS distance must be removed';
 assert (
   select min_age=20 and max_age=28 and preferred_gender='Nu' and preferred_faculty='FIT' and verified_only
   from public.search_preferences where student_id='91000000-0000-4000-8000-000000000001'
 ), 'Other legacy preferences must survive upgrade';
 assert (
   select count(*)=3
   from (values
     ('95000000-0000-4000-8000-000000000001'::uuid,'XAC_THUC_CHO_DUYET','91000000-0000-4000-8000-000000000001'::uuid,'DA_DOC','{}'::jsonb),
     ('95000000-0000-4000-8000-000000000002'::uuid,'XAC_THUC_DUYET','91000000-0000-4000-8000-000000000001'::uuid,'CHUA_DOC','{}'::jsonb),
     ('95000000-0000-4000-8000-000000000003'::uuid,'XAC_THUC_TU_CHOI','91000000-0000-4000-8000-000000000002'::uuid,'CHUA_DOC','{"rejectionReason":"Synthetic review note"}'::jsonb)
   ) as legacy(id,type,recipient_id,status,metadata)
   join public.notifications n on n.id=legacy.id and n.type::text=legacy.type and n.metadata=legacy.metadata
   join public.notification_recipients r on r.notification_id=n.id and r.recipient_id=legacy.recipient_id
     and r.status::text=legacy.status and (r.read_at is not null)=(legacy.status='DA_DOC')
 ), 'Legacy verification history and delivery state must survive upgrade';
 assert not student_private.is_profile_published('91000000-0000-4000-8000-000000000001'), 'Legacy content must not become public without review';
 assert student_private.public_profile('91000000-0000-4000-8000-000000000001')->>'bio' is null, 'Unreviewed legacy bio must remain private';
 assert student_private.public_profile('91000000-0000-4000-8000-000000000001')->>'fullName'='Sinh viên UIT', 'Upgrade must not publish legacy legal names';
 assert (select body='Preserve this synthetic history' from public.messages where id='94000000-0000-4000-8000-000000000001'), 'Messages must survive upgrade';
 assert (select body=repeat('x',1001) from public.messages where id='94000000-0000-4000-8000-000000000002'), 'Long legacy messages must survive upgrade';
 insert into public.messages(conversation_id,sender_id,body)
 values ('93000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001',repeat('x',1000));
 begin
   insert into public.messages(conversation_id,sender_id,body)
   values ('93000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001',repeat('x',1001));
   raise exception 'New messages must be limited to 1000 characters';
 exception when check_violation then
   get stacked diagnostics violated_constraint = constraint_name;
   assert violated_constraint='messages_body_max_1000', 'Expected the new message length constraint';
 end;
 update public.messages set body=null,status='DA_XOA',deleted_at=now()
 where id='94000000-0000-4000-8000-000000000002';
 assert (select status='DA_XOA' and body is null and deleted_at is not null
   from public.messages where id='94000000-0000-4000-8000-000000000002'), 'Long legacy messages must remain recallable';
 assert (select match_id='92000000-0000-4000-8000-000000000001' from public.conversations where id='93000000-0000-4000-8000-000000000001'), 'Conversation and match identity must survive upgrade';
 assert not exists(select 1 from student_private.activity_events where kind='MESSAGE' and resource_id='94000000-0000-4000-8000-000000000001'), 'Historical events must not be fabricated by upgrade';
end $$;
rollback;
