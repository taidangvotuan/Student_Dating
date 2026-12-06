-- Disposable database only, after resetting to 20261129000300.
begin;
update student_private.pilot_settings set signups_open=true where singleton;
insert into student_private.pilot_invitations(email) values ('upgrade-a@gm.uit.edu.vn'),('upgrade-b@gm.uit.edu.vn');
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('91000000-0000-4000-8000-000000000001','upgrade-a@gm.uit.edu.vn',now(),'{"fullname":"Legacy A","birthday":"2000-01-01"}'),
 ('91000000-0000-4000-8000-000000000002','upgrade-b@gm.uit.edu.vn',now(),'{"fullname":"Legacy B","birthday":"2000-01-01"}');
update public.profiles set visibility='CON_HOAT_DONG',bio='Legacy content awaiting review'
 where student_id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002');
insert into public.interactions(actor_id,target_id,kind) values
 ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002','THICH'),
 ('91000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000001','THICH');
insert into public.matches(id,student_a_id,student_b_id) values
 ('92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002');
insert into public.conversations(id,match_id) values
 ('93000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001');
insert into public.messages(id,conversation_id,sender_id,body) values
 ('94000000-0000-4000-8000-000000000001','93000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','Preserve this synthetic history');
update student_private.pilot_settings set signups_open=false where singleton;
commit;
