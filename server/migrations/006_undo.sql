create table undo (
  id uuid primary key default gen_random_uuid(),
  was jsonb not null, -- what a change of many products replaced, so that one press puts it back
  created_at timestamptz not null
);
create index on undo (created_at);
