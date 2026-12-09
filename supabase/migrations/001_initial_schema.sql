-- ============================================================================
-- Comunidad Carrión · Esquema inicial
-- Inferido del código fuente:
--   src/lib/authUtils.ts        -> profiles
--   src/lib/communityService.ts -> posts, post_comments, room_messages, reports
--   src/lib/errorLogger.ts      -> app_logs
--   src/components/*            -> columnas usadas por la UI
--
-- Ejecutar en el SQL Editor de Supabase (o con `supabase db push`).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Tablas
-- ----------------------------------------------------------------------------

-- Perfiles de estudiantes y docentes (tipo UserProfile en authUtils.ts)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  role text not null default 'Estudiante' check (role in ('Estudiante', 'Docente')),
  student_code text,
  contact_info text,
  career text not null default 'Enfermería',
  is_founder boolean not null default false,
  created_at timestamptz not null default now()
);

-- Muro de publicaciones (tipo Post en communityService.ts)
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  text text not null default '',
  author text not null,
  sticker text,
  likes integer not null default 0,
  user_id uuid references public.profiles (id) on delete set null,
  author_role text,
  author_career text,
  author_is_founder boolean not null default false,
  created_at timestamptz not null default now()
);

-- Comentarios del muro (tipo PostComment)
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  author_role text,
  author_career text,
  author_is_founder boolean not null default false,
  text text not null default '',
  sticker text,
  created_at timestamptz not null default now()
);

-- Salas de chat por carrera (tipo RoomMessage)
create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room text not null,
  user_id uuid references public.profiles (id) on delete set null,
  author_name text not null,
  author_role text,
  author_career text,
  author_is_founder boolean not null default false,
  text text not null default '',
  sticker text,
  created_at timestamptz not null default now()
);

-- Reportes de moderación (submitPostReport en communityService.ts)
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  reporter_id uuid references public.profiles (id) on delete set null,
  reporter_name text,
  reason text not null,
  created_at timestamptz not null default now()
);

-- Logs de errores de la app (errorLogger.ts y AdminMonitor.tsx)
create table if not exists public.app_logs (
  id uuid primary key default gen_random_uuid(),
  error_message text not null,
  stack_trace text,
  screen text not null default 'unknown',
  device_info text not null default 'unknown',
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Índices (según las consultas del código)
-- ----------------------------------------------------------------------------
create index if not exists posts_created_at_idx
  on public.posts (created_at desc);
create index if not exists post_comments_post_id_idx
  on public.post_comments (post_id, created_at);
create index if not exists room_messages_room_idx
  on public.room_messages (room, created_at);
create index if not exists reports_post_id_idx
  on public.reports (post_id);
create index if not exists app_logs_created_at_idx
  on public.app_logs (created_at desc);

-- ----------------------------------------------------------------------------
-- 3. Helper para identificar al fundador
-- La app nunca escribe profiles.is_founder: se marca manualmente al fundador
-- (por ejemplo, con un UPDATE desde el SQL Editor de Supabase).
-- ----------------------------------------------------------------------------
create or replace function public.is_founder()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.is_founder from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

-- ----------------------------------------------------------------------------
-- 4. Row Level Security
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.post_comments enable row level security;
alter table public.room_messages enable row level security;
alter table public.reports enable row level security;
alter table public.app_logs enable row level security;

-- profiles: lectura para usuarios autenticados (directorio del muro),
-- cada usuario solo puede crear/editar su propio perfil.
create policy "profiles_select_authenticated"
  on public.profiles for select to authenticated using (true);
create policy "profiles_insert_own"
  on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (auth.uid() = id) with check (auth.uid() = id);

-- posts: muro compartido; solo el autor inserta; cualquiera autenticado
-- actualiza (implementación actual de likes con contador simple);
-- borra el autor o el fundador (moderación).
create policy "posts_select_authenticated"
  on public.posts for select to authenticated using (true);
create policy "posts_insert_own"
  on public.posts for insert to authenticated with check (auth.uid() = user_id);
create policy "posts_update_authenticated"
  on public.posts for update to authenticated using (true) with check (true);
create policy "posts_delete_own_or_founder"
  on public.posts for delete to authenticated
  using (auth.uid() = user_id or public.is_founder());

-- post_comments: visibles para todos; inserta en nombre propio;
-- borra el autor o el fundador.
create policy "post_comments_select_authenticated"
  on public.post_comments for select to authenticated using (true);
create policy "post_comments_insert_own"
  on public.post_comments for insert to authenticated with check (auth.uid() = user_id);
create policy "post_comments_delete_own_or_founder"
  on public.post_comments for delete to authenticated
  using (auth.uid() = user_id or public.is_founder());

-- room_messages: chat por carrera visible para todos; inserta en nombre propio.
create policy "room_messages_select_authenticated"
  on public.room_messages for select to authenticated using (true);
create policy "room_messages_insert_own"
  on public.room_messages for insert to authenticated with check (auth.uid() = user_id);
create policy "room_messages_delete_own_or_founder"
  on public.room_messages for delete to authenticated
  using (auth.uid() = user_id or public.is_founder());

-- reports: cualquiera autenticado reporta; solo el fundador los lee.
create policy "reports_insert_authenticated"
  on public.reports for insert to authenticated
  with check (auth.uid() = reporter_id);
create policy "reports_select_founder"
  on public.reports for select to authenticated using (public.is_founder());

-- app_logs: el logger puede escribir incluso antes de iniciar sesión
-- (pantalla de auth), pero solo el fundador los consulta en AdminMonitor.
create policy "app_logs_insert_any"
  on public.app_logs for insert to anon, authenticated with check (true);
create policy "app_logs_select_founder"
  on public.app_logs for select to authenticated using (public.is_founder());

-- ----------------------------------------------------------------------------
-- 5. Realtime (canales usados en MainApp.tsx y AdminMonitor.tsx)
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['posts', 'post_comments', 'room_messages', 'app_logs']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
