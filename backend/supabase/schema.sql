-- MentorConnect schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default 'User',
  role text not null check (role in ('mentor','student')),
  bio text,
  skills text[] not null default '{}',
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1), 'User'),
    case when new.raw_user_meta_data->>'role' = 'mentor' then 'mentor' else 'student' end
  )
  on conflict (id) do update set
    name = excluded.name,
    role = excluded.role;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_mentorconnect on auth.users;
create trigger on_auth_user_created_mentorconnect
after insert on auth.users
for each row execute procedure public.handle_new_user();

insert into public.profiles (id, name, role)
select u.id,
       coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1), 'User'),
       case when u.raw_user_meta_data->>'role' = 'mentor' then 'mentor' else 'student' end
from auth.users u
on conflict (id) do nothing;

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  mentor_id uuid not null references auth.users(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  scheduled_at timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled','active','completed','cancelled')),
  created_at timestamptz not null default now(),
  constraint sessions_distinct_participants check (mentor_id <> student_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  content text not null check (char_length(trim(content)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists profiles_role_name_idx on public.profiles(role, name);
create index if not exists sessions_mentor_created_idx on public.sessions(mentor_id, created_at desc);
create index if not exists sessions_student_created_idx on public.sessions(student_id, created_at desc);
create index if not exists messages_session_created_idx on public.messages(session_id, created_at asc);

alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.messages enable row level security;

drop policy if exists "Authenticated users can read profiles" on public.profiles;
create policy "Authenticated users can read profiles" on public.profiles
for select to authenticated using (true);
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles
for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "Participants can read sessions" on public.sessions;
create policy "Participants can read sessions" on public.sessions
for select to authenticated using (auth.uid() = mentor_id or auth.uid() = student_id);
drop policy if exists "Mentors can create own sessions" on public.sessions;
create policy "Mentors can create own sessions" on public.sessions
for insert to authenticated with check (
  auth.uid() = mentor_id and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'mentor')
);
drop policy if exists "Participants can update sessions" on public.sessions;
drop policy if exists "Mentors can update own sessions" on public.sessions;
create policy "Mentors can update own sessions" on public.sessions
for update to authenticated using (auth.uid() = mentor_id)
with check (auth.uid() = mentor_id);

drop policy if exists "Participants can read messages" on public.messages;
create policy "Participants can read messages" on public.messages
for select to authenticated using (
  exists (select 1 from public.sessions s where s.id = session_id and (s.mentor_id = auth.uid() or s.student_id = auth.uid()))
);
drop policy if exists "Participants can send messages as themselves" on public.messages;
create policy "Participants can send messages as themselves" on public.messages
for insert to authenticated with check (
  sender_id = auth.uid() and exists (
    select 1 from public.sessions s where s.id = session_id and (s.mentor_id = auth.uid() or s.student_id = auth.uid())
  )
);

grant select, update on public.profiles to authenticated;
grant select, insert, update on public.sessions to authenticated;
grant select, insert on public.messages to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
when undefined_object then null;
end $$;
