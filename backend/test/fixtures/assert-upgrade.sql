begin;
set local plpgsql.check_asserts=on;
do $$
begin
 assert (select count(*)=2 from public.students where id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002')), 'Upgrade must preserve account IDs';
 assert (select count(*)=2 from student_private.profile_revisions where student_id in ('91000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002') and status='PENDING' and bio='Legacy content awaiting review'), 'Legacy bios must become pending drafts';
 assert not student_private.is_pilot_member('91000000-0000-4000-8000-000000000001'), 'Legacy invitation alone must not certify a student identity';
 assert not student_private.is_profile_published('91000000-0000-4000-8000-000000000001'), 'Legacy content must not become public without review';
 assert student_private.public_profile('91000000-0000-4000-8000-000000000001')->>'bio' is null, 'Unreviewed legacy bio must remain private';
 assert student_private.public_profile('91000000-0000-4000-8000-000000000001')->>'fullName'='Sinh viên UIT', 'Upgrade must not publish legacy legal names';
 assert (select body='Preserve this synthetic history' from public.messages where id='94000000-0000-4000-8000-000000000001'), 'Messages must survive upgrade';
 assert (select match_id='92000000-0000-4000-8000-000000000001' from public.conversations where id='93000000-0000-4000-8000-000000000001'), 'Conversation and match identity must survive upgrade';
 assert not exists(select 1 from student_private.activity_events where kind='MESSAGE' and resource_id='94000000-0000-4000-8000-000000000001'), 'Historical events must not be fabricated by upgrade';
end $$;
rollback;
