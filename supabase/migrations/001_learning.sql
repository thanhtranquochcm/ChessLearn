create table public.profiles(user_id uuid primary key references auth.users on delete cascade, created_at timestamptz default now());
create table public.lesson_progress(user_id uuid references auth.users on delete cascade, lesson text, version integer, step integer not null check(step>=0), primary key(user_id,lesson,version));
create table public.puzzle_attempts(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,puzzle text not null,version integer not null,moves text[] not null,solved boolean not null,created_at timestamptz default now());
create table public.bot_games(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users on delete cascade,pgn text not null,result text not null check(result in ('1-0','0-1','1/2-1/2')),created_at timestamptz default now());
do $$ declare t text; begin
foreach t in array array['profiles','lesson_progress','puzzle_attempts','bot_games'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from anon, authenticated, public',t);
execute format('grant select,insert,update on public.%I to authenticated',t);
execute format('create policy learner on public.%I to authenticated using (user_id=auth.uid()) with check(user_id=auth.uid())',t);
end loop; end $$;
