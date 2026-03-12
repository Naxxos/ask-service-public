-- Conversations table
create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Nouvelle conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Messages table
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  sources jsonb,
  created_at timestamptz not null default now()
);

-- Indexes
create index idx_conversations_user_id on conversations(user_id, updated_at desc);
create index idx_messages_conversation_id on messages(conversation_id, created_at asc);

-- RLS
alter table conversations enable row level security;
alter table messages enable row level security;

-- Users can only access their own conversations
create policy conversations_select on conversations for select using (auth.uid() = user_id);
create policy conversations_insert on conversations for insert with check (auth.uid() = user_id);
create policy conversations_update on conversations for update using (auth.uid() = user_id);
create policy conversations_delete on conversations for delete using (auth.uid() = user_id);

-- Users can only access messages from their own conversations
create policy messages_select on messages for select using (
  exists (select 1 from conversations c where c.id = conversation_id and c.user_id = auth.uid())
);
create policy messages_insert on messages for insert with check (
  exists (select 1 from conversations c where c.id = conversation_id and c.user_id = auth.uid())
);

-- Auto-update updated_at on conversations when a message is inserted
create or replace function update_conversation_timestamp()
returns trigger as $$
begin
  update conversations set updated_at = now() where id = NEW.conversation_id;
  return NEW;
end;
$$ language plpgsql security definer;

create trigger trg_update_conversation_timestamp
after insert on messages
for each row execute function update_conversation_timestamp();
