-- ============================================================================
-- Vitanora — Saadet Erkuş Kişisel Diyetisyen Yönetim Paneli
-- Supabase PostgreSQL Veritabanı Şeması ve RLS Güvenlik Politikaları
-- ============================================================================

-- 1. Danışanlar Tablosu
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  first_name text not null,
  last_name text not null,
  age integer not null check (age >= 1 and age <= 120),
  height_cm numeric(5, 1) not null check (height_cm >= 40 and height_cm <= 250),
  weight_kg numeric(5, 1) not null check (weight_kg >= 5 and weight_kg <= 350),
  diet_type text not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  deleted_at timestamptz default null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Mükerrer danışan kaydını veritabanı düzeyinde önleyen tekil indeks
create unique index if not exists idx_clients_unique_active
  on public.clients (user_id, lower(trim(first_name)), lower(trim(last_name)), age)
  where deleted_at is null;

-- 2. Diyet Listesi & Kilo Geçmişi Tablosu (Eski listeler asla ezilmez)
create table if not exists public.diet_histories (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  diet_type text not null,
  weight_kg numeric(5, 1) not null check (weight_kg >= 5 and weight_kg <= 350),
  content text not null,
  notes text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_diet_histories_client_id
  on public.diet_histories (client_id, created_at desc);

-- 3. Row Level Security (RLS) — Public erişim tamamen kapalıdır
alter table public.clients enable row level security;
alter table public.diet_histories enable row level security;

-- Yalnızca giriş yapmış yetkili diyetisyen kendi kayıtlarını görebilir ve yönetebilir
create policy "clients_select_own"
  on public.clients for select
  using (auth.uid() = user_id);

create policy "clients_insert_own"
  on public.clients for insert
  with check (auth.uid() = user_id);

create policy "clients_update_own"
  on public.clients for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "clients_delete_own"
  on public.clients for delete
  using (auth.uid() = user_id);

create policy "diet_histories_select_own"
  on public.diet_histories for select
  using (auth.uid() = user_id);

create policy "diet_histories_insert_own"
  on public.diet_histories for insert
  with check (auth.uid() = user_id);

create policy "diet_histories_update_own"
  on public.diet_histories for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "diet_histories_delete_own"
  on public.diet_histories for delete
  using (auth.uid() = user_id);
