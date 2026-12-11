-- Disposable database only, after resetting to 20261129000300.
begin;
update student_private.pilot_settings set signups_open=true where singleton;
insert into student_private.pilot_invitations(email) values ('upgrade-a@gm.uit.edu.vn'),('upgrade-b@gm.uit.edu.vn');
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('91000000-0000-4000-8000-000000000001','upgrade-a@gm.uit.edu.vn',now(),'{"fullname":"Legacy A","birthday":"2000-01-01"}'),
 ('91000000-0000-4000-8000-000000000002','upgrade-b@gm.uit.edu.vn',now(),'{"fullname":"Legacy B","birthday":"2000-01-01"}');
update public.profiles set visibility='CON_HOAT_DONG',bio='Legacy content awaiting review'
 where student_id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002');
insert into public.search_preferences(student_id,min_age,max_age,preferred_gender,preferred_faculty,max_distance_km,verified_only)
 values ('91000000-0000-4000-8000-000000000001',20,28,'Nu','FIT',15,true);
insert into student_private.profile_locations(student_id,latitude,longitude)
 values ('91000000-0000-4000-8000-000000000001',10.5,106.5);
update public.verifications set status='DA_XAC_THUC',student_number='LEGACY_UPGRADE_A',
 card_storage_path='synthetic/legacy-card.jpg',submitted_at=now(),
 reviewer_id='91000000-0000-4000-8000-000000000002',reviewed_at=now()
 where student_id='91000000-0000-4000-8000-000000000001';
insert into public.notifications(id,type,metadata) values
 ('95000000-0000-4000-8000-000000000001','XAC_THUC_CHO_DUYET','{}'),
 ('95000000-0000-4000-8000-000000000002','XAC_THUC_DUYET','{}'),
 ('95000000-0000-4000-8000-000000000003','XAC_THUC_TU_CHOI','{"rejectionReason":"Synthetic review note"}');
insert into public.notification_recipients(notification_id,recipient_id,status,read_at) values
 ('95000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','DA_DOC',now()),
 ('95000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000001','CHUA_DOC',null),
 ('95000000-0000-4000-8000-000000000003','91000000-0000-4000-8000-000000000002','CHUA_DOC',null);
insert into public.interactions(actor_id,target_id,kind) values
 ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002','THICH'),
 ('91000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000001','THICH');
insert into public.matches(id,student_a_id,student_b_id) values
 ('92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002');
insert into public.conversations(id,match_id) values
 ('93000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001');
insert into public.messages(id,conversation_id,sender_id,body) values
 ('94000000-0000-4000-8000-000000000001','93000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','Preserve this synthetic history'),
 ('94000000-0000-4000-8000-000000000002','93000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001',repeat('x',1001));
update student_private.pilot_settings set signups_open=false where singleton;
commit;
