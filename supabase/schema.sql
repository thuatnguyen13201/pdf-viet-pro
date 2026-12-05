-- =====================================================================
-- PDF VIỆT PRO — Supabase Database & Auth Schema (Miễn phí)
-- Chạy toàn bộ file này trong Supabase Dashboard -> SQL Editor -> New query
-- =====================================================================

-- 1. Bảng hồ sơ người dùng (liên kết trực tiếp auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'Thành viên',
  email text not null,
  avatar_url text,
  role text not null default 'member' check (role in ('member', 'admin')),
  status text not null default 'active' check (status in ('active', 'locked')),
  total_uses integer not null default 0,
  daily_uses jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 2. Hàm kiểm tra quyền Admin (SECURITY DEFINER để tránh đệ quy RLS)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
      and status = 'active'
  );
$$;

-- 3. Trigger tự động tạo profile khi người dùng đăng ký Email hoặc đăng nhập Google lần đầu
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
  pic_url text;
begin
  display_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    split_part(coalesce(new.email, 'Thanh_vien'), '@', 1)
  );
  pic_url := coalesce(
    new.raw_user_meta_data ->> 'avatar_url',
    new.raw_user_meta_data ->> 'picture'
  );

  insert into public.profiles (id, name, email, avatar_url, role, status)
  values (
    new.id,
    display_name,
    coalesce(new.email, ''),
    pic_url,
    'member',
    'active'
  )
  on conflict (id) do update
    set avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
        name = coalesce(nullif(public.profiles.name, ''), excluded.name);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4. Chặn người dùng thường tự sửa cột role hoặc status
create or replace function public.prevent_non_admin_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role or new.status is distinct from old.status then
      raise exception 'Chỉ Quản trị viên mới có quyền thay đổi vai trò hoặc trạng thái tài khoản.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_non_admin_role_change on public.profiles;
create trigger trg_prevent_non_admin_role_change
  before update on public.profiles
  for each row execute function public.prevent_non_admin_role_change();

-- Chính sách RLS cho public.profiles
drop policy if exists "Users read own profile or admin reads all" on public.profiles;
create policy "Users read own profile or admin reads all"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users update own usage or admin updates any" on public.profiles;
create policy "Users update own usage or admin updates any"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- 5. Bảng cấu hình hệ thống toàn trang (Real-time đồng bộ cho mọi người dùng)
create table if not exists public.system_config (
  id text primary key,
  config jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.system_config enable row level security;

drop policy if exists "Anyone can read system config" on public.system_config;
create policy "Anyone can read system config"
  on public.system_config for select
  using (true);

drop policy if exists "Only admins write system config" on public.system_config;
create policy "Only admins write system config"
  on public.system_config for all
  using (public.is_admin())
  with check (public.is_admin());

-- Bật Supabase Realtime cho bảng system_config
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'system_config'
  ) then
    alter publication supabase_realtime add table public.system_config;
  end if;
end $$;

-- 6. Bảng nhật ký hoạt động xử lý PDF
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  timestamp timestamptz not null default now(),
  user_id uuid references public.profiles (id) on delete set null,
  user_name text not null,
  user_email text,
  role text not null check (role in ('guest', 'member', 'admin')),
  tool_id text not null,
  tool_name text not null,
  file_name text not null,
  file_size bigint not null default 0,
  category text not null
);

alter table public.activity_logs enable row level security;

drop policy if exists "Anyone can insert activity logs" on public.activity_logs;
create policy "Anyone can insert activity logs"
  on public.activity_logs for insert
  with check (true);

drop policy if exists "Users see own logs and admins see all" on public.activity_logs;
create policy "Users see own logs and admins see all"
  on public.activity_logs for select
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Only admins can delete activity logs" on public.activity_logs;
create policy "Only admins can delete activity logs"
  on public.activity_logs for delete
  using (public.is_admin());

-- =====================================================================
-- 7. QUYỀN TRUY CẬP SCHEMA / BẢNG & ĐỒNG BỘ USER CŨ SANG PROFILES
-- =====================================================================
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select on public.system_config to anon, authenticated;
grant insert, update, delete on public.system_config to authenticated;
grant insert, select, delete on public.activity_logs to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

insert into public.profiles (id, name, email, avatar_url, role, status)
select
  u.id,
  coalesce(
    u.raw_user_meta_data ->> 'full_name',
    u.raw_user_meta_data ->> 'name',
    split_part(coalesce(u.email, 'Thanh_vien'), '@', 1)
  ),
  coalesce(u.email, ''),
  coalesce(
    u.raw_user_meta_data ->> 'avatar_url',
    u.raw_user_meta_data ->> 'picture'
  ),
  'member',
  'active'
from auth.users u
on conflict (id) do nothing;

-- =====================================================================
-- 8. CẤP QUYỀN QUẢN TRỊ VIÊN (ADMIN)
-- Thay email của bạn vào dòng dưới rồi bôi đen chạy riêng dòng UPDATE này:
--
-- update public.profiles set role = 'admin' where lower(email) = lower('email_cua_ban@gmail.com');
-- =====================================================================
