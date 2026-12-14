-- AI moderation tracking and configuration for profile revisions (avatar + bio).
create table student_private.ai_moderation_results (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('PROFILE_REVISION', 'MEDIA_ASSET')),
  target_id uuid not null,
  provider text not null,
  model text not null,
  status text not null check (status in ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),
  decision text check (decision in ('SAFE', 'REVIEW', 'REJECT')),
  risk_score numeric(4,3) check (risk_score >= 0 and risk_score <= 1),
  categories jsonb not null default '[]'::jsonb,
  summary text,
  raw_response jsonb,
  error_message text,
  attempts integer not null default 0,
  next_retry_at timestamptz,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index ai_moderation_results_target_idx
  on student_private.ai_moderation_results(target_type, target_id, created_at desc);

alter table student_private.profile_revisions
  add column ai_status text not null default 'PENDING'
    check (ai_status in ('PENDING', 'SAFE', 'REVIEW', 'REJECT', 'FAILED', 'SKIPPED')),
  add column ai_risk_score numeric(4,3),
  add column ai_summary text,
  add column ai_categories jsonb not null default '[]'::jsonb,
  add column ai_attempts integer not null default 0,
  add column ai_next_retry_at timestamptz,
  add column reviewed_by_ai boolean not null default false;

create index profile_revisions_ai_pending_idx
  on student_private.profile_revisions(ai_status, ai_next_retry_at, created_at)
  where status = 'PENDING';

alter table student_private.application_settings
  add column ai_moderation_config jsonb not null default '{
    "enabled": true,
    "autoApproveEnabled": false,
    "autoRejectEnabled": true,
    "lowRiskThreshold": 0.2,
    "highRiskThreshold": 0.85,
    "requireHumanFace": false
  }'::jsonb;
