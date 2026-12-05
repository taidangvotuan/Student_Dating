-- Administrative data stays behind the application authorization boundary.
create table student_private.audit_events (
  id uuid primary key default gen_random_uuid(), actor_id uuid references public.students(id),
  subject_id uuid references public.students(id), action text not null, details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table student_private.activity_events (
  id bigint generated always as identity primary key, student_id uuid references public.students(id),
  kind text not null, resource_id text not null, occurrence_key text not null default txid_current()::text, faculty text, class_name text, cohort text,
  account_status text, interests jsonb not null default '[]', occurred_at timestamptz not null default clock_timestamp()
);
create index activity_events_period_idx on student_private.activity_events(occurred_at,kind);
create index activity_events_student_idx on student_private.activity_events(student_id,occurred_at);
create table student_private.interest_groups (
 id uuid primary key default gen_random_uuid(), name text not null unique check(length(btrim(name)) between 1 and 200), is_active boolean not null default true
);
create table student_private.interest_classifications (
 interest_id uuid primary key references public.interests(id), group_id uuid references student_private.interest_groups(id)
);
create table student_private.application_settings (
 singleton boolean primary key default true check(singleton), version integer not null default 1, analytics_started_at timestamptz not null default now(),
 email_domains jsonb not null default '["gm.uit.edu.vn","uit.edu.vn"]', community_rules text not null default 'Tôn trọng quyền riêng tư. Không quấy rối, giả mạo hoặc đăng nội dung không phù hợp.', updated_at timestamptz not null default now()
);
insert into student_private.application_settings default values;
create table student_private.semesters (
 id uuid primary key default gen_random_uuid(), name text not null unique, starts_on date not null, ends_on date not null,
 check(ends_on > starts_on)
);
create table student_private.report_assignments (
 report_id uuid primary key references public.reports(id), reviewer_id uuid not null references public.students(id),
 assigned_by uuid not null references public.students(id), assigned_at timestamptz not null default now()
);
create table student_private.report_snapshots (
 report_id uuid primary key references public.reports(id), content jsonb not null, created_at timestamptz not null default now()
);
create table student_private.account_sanctions (
 id uuid primary key default gen_random_uuid(), student_id uuid not null references public.students(id),
 actor_id uuid not null references public.students(id), report_id uuid references public.reports(id),
 action text not null check(action in ('WARN','HIDE_CONTENT','SUSPEND','BAN')),
 reason text not null check(length(btrim(reason)) > 0), ends_at timestamptz,
 revoked_at timestamptz, created_at timestamptz not null default now(),
 check((action = 'SUSPEND' and ends_at > created_at) or (action <> 'SUSPEND' and ends_at is null))
);
create index account_sanctions_active_idx on student_private.account_sanctions(student_id,ends_at) where revoked_at is null;

create function student_private.protect_append_only() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'History is append-only.' using errcode = 'insufficient_privilege'; end;
$$;
create trigger immutable_audit before update or delete on student_private.audit_events for each row execute function student_private.protect_append_only();
create trigger immutable_activity before update or delete on student_private.activity_events for each row execute function student_private.protect_append_only();
create trigger immutable_report_snapshot before update or delete on student_private.report_snapshots for each row execute function student_private.protect_append_only();

create function student_private.record_activity(p_student uuid,p_kind text,p_resource text) returns void
language sql security definer set search_path = '' as $$
 insert into student_private.activity_events(student_id,kind,resource_id,faculty,class_name,cohort,account_status,interests)
 select p_student,p_kind,p_resource,coalesce(roster.faculty,profile.faculty),roster.class_name,
 coalesce(roster.cohort,profile.cohort),case when controls.deactivated_at is not null then 'NGUNG_SU_DUNG' else student.account_status::text end,
 coalesce((select jsonb_agg(jsonb_build_object('id',interest.id,'name',interest.name,'group',groups.name))
   from public.profile_interests chosen join public.interests interest on interest.id=chosen.interest_id
   left join student_private.interest_classifications classification on classification.interest_id=interest.id
   left join student_private.interest_groups groups on groups.id=classification.group_id
   where chosen.student_id=p_student),'[]'::jsonb)
 from public.students student join auth.users auth_user on auth_user.id=student.id left join public.profiles profile on profile.student_id=student.id
 left join student_private.account_controls controls on controls.student_id=student.id
 left join student_private.student_identities identity on identity.student_id=student.id
 left join student_private.student_roster roster on roster.student_number=identity.student_number or (identity.student_id is null and roster.email=lower(btrim(auth_user.email)))
 where student.id=p_student;
$$;
create function student_private.capture_activity() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if tg_table_name='students' then
  if tg_op='INSERT' then perform student_private.record_activity(new.id,'REGISTERED',new.id::text);
  elsif new.account_status is distinct from old.account_status then perform student_private.record_activity(new.id,'ACCOUNT_'||new.account_status::text,new.id::text); end if;
 elsif tg_table_name='student_identities' then perform student_private.record_activity(new.student_id,'VERIFIED',new.student_id::text);
 elsif tg_table_name='interactions' then
  if new.kind::text='THICH' and (tg_op='INSERT' or old.kind is distinct from new.kind) then perform student_private.record_activity(new.actor_id,'LIKE',new.actor_id::text||':'||new.target_id::text); end if;
 elsif tg_table_name='matches' then
  if tg_op='INSERT' then
   perform student_private.record_activity(new.student_a_id,'FIRST_MATCH',new.id::text);
   perform student_private.record_activity(new.student_b_id,'FIRST_MATCH',new.id::text);
  elsif old.status::text='DA_HUY' and new.status::text<>'DA_HUY' then
   perform student_private.record_activity(new.student_a_id,'REMATCH',new.id::text);
   perform student_private.record_activity(new.student_b_id,'REMATCH',new.id::text);
  end if;
 elsif tg_table_name='conversations' then
  perform student_private.record_activity(m.student_a_id,'CONVERSATION',new.id::text) from public.matches m where m.id=new.match_id;
  perform student_private.record_activity(m.student_b_id,'CONVERSATION',new.id::text) from public.matches m where m.id=new.match_id;
 elsif tg_table_name='messages' then perform student_private.record_activity(new.sender_id,'MESSAGE',new.conversation_id::text);
 elsif tg_table_name='account_controls' then
  if new.deactivated_at is not null then perform student_private.record_activity(new.student_id,'DEACTIVATED',new.student_id::text);
  elsif tg_op='UPDATE' and old.deactivated_at is not null then perform student_private.record_activity(new.student_id,'REACTIVATED',new.student_id::text); end if;
 elsif tg_table_name='account_sanctions' then perform student_private.record_activity(new.student_id,new.action,new.id::text);
 end if;
 return new;
end;
$$;
create trigger activity_students after insert or update of account_status on public.students for each row execute function student_private.capture_activity();
create trigger activity_verification after insert on student_private.student_identities for each row execute function student_private.capture_activity();
create trigger activity_likes after insert or update of kind on public.interactions for each row execute function student_private.capture_activity();
create trigger activity_matches after insert or update of status on public.matches for each row execute function student_private.capture_activity();
create trigger activity_conversations after insert on public.conversations for each row execute function student_private.capture_activity();
create trigger activity_messages after insert on public.messages for each row execute function student_private.capture_activity();
create trigger activity_accounts after insert or update of deactivated_at on student_private.account_controls for each row execute function student_private.capture_activity();
create trigger activity_sanctions after insert on student_private.account_sanctions for each row execute function student_private.capture_activity();

-- Current settings are consulted for every new signup; closing admission never
-- invents identity or modifies already linked student identities.
create function student_private.check_admission_domain() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if not exists(select 1 from student_private.application_settings settings,
 jsonb_array_elements_text(settings.email_domains) domain(value)
 where lower(split_part(new.email,'@',2))=domain.value) then
  raise exception 'Email domain is not enabled.' using errcode='check_violation';
 end if;
 return new;
end;
$$;
create trigger check_configured_domain before insert on auth.users for each row execute function student_private.check_admission_domain();

-- Backend-only access, including all security-definer helpers.
do $$ declare name text; begin
 foreach name in array array['audit_events','activity_events','interest_groups','interest_classifications','application_settings','semesters','report_assignments','report_snapshots','account_sanctions'] loop
  execute format('alter table student_private.%I enable row level security',name);
  execute format('revoke all on student_private.%I from public,anon,authenticated',name);
 end loop;
end $$;
revoke all on function student_private.record_activity(uuid,text,text),student_private.capture_activity(),student_private.protect_append_only(),student_private.check_admission_domain() from public,anon,authenticated;
