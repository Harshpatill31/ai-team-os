create extension if not exists vector;

create table if not exists workspaces (
    id uuid primary key default gen_random_uuid(),
    name text,
    created_at timestamptz default now()
);

create table if not exists projects (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid references workspaces(id),
    title text,
    brief text,
    health_status text default 'Healthy',
    health_score int default 100,
    ai_brief text,
    created_at timestamptz default now()
);

create table if not exists tasks (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references projects(id),
    title text,
    team text check (team in ('Product', 'Engineering', 'Marketing')),
    status text default 'Todo' check (status in ('Todo', 'In-Progress', 'Blocked', 'Done')),
    embedding vector(768),
    created_at timestamptz default now()
);

create table if not exists task_dependencies (
    id uuid primary key default gen_random_uuid(),
    task_id uuid references tasks(id) on delete cascade,
    depends_on_task_id uuid references tasks(id) on delete cascade
);

create table if not exists messages (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references projects(id),
    sender text,
    content text,
    embedding vector(768),
    created_at timestamptz default now()
);

create table if not exists audit_logs (
    id uuid primary key default gen_random_uuid(),
    project_id uuid references projects(id),
    action_type text,
    description text,
    proposed_payload jsonb,
    status text default 'Pending' check (status in ('Pending', 'Approved', 'Rejected')),
    created_at timestamptz default now()
);
