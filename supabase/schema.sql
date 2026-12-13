-- Run once in Supabase: SQL Editor → New query → paste → Run.

-- One row per reel we've checked. Viral reels are checked once and reused.
create table if not exists reel_checks (
  reel_id    text primary key,
  result     jsonb not null,
  created_at timestamptz not null default now()
);

-- Meta can send the same webhook twice. This stops double replies.
create table if not exists processed_messages (
  mid        text primary key,
  created_at timestamptz not null default now()
);

-- Every request, for daily limits and your own stats.
create table if not exists requests (
  id         bigserial primary key,
  sender_id  text not null,
  reel_id    text,
  cached     boolean not null default false,
  status     text not null,
  created_at timestamptz not null default now()
);
create index if not exists requests_sender_time on requests (sender_id, created_at);

-- Lock the tables to everyone except the server's service role key.
alter table reel_checks        enable row level security;
alter table processed_messages enable row level security;
alter table requests           enable row level security;
