-- ============================================================
-- NOQTA POS — Schéma Supabase complet
-- À exécuter dans le SQL Editor de Supabase (project > SQL Editor)
-- ============================================================

-- ---------- EXTENSIONS ----------
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ---------- ENUMS ----------
create type user_role as enum ('owner', 'cashier');
create type order_status as enum ('draft', 'awaiting_payment', 'paid', 'cancelled', 'failed', 'refunded');
create type product_unit as enum ('piece', 'kg', 'g', 'l', 'ml');
create type payment_method as enum ('sumup', 'cash', 'other');

-- ============================================================
-- TABLE: profiles
-- Stocke le rôle métier des utilisateurs (lié à auth.users)
-- ============================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role user_role not null default 'cashier',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_profiles_role on public.profiles(role);

-- Trigger updated_at
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Auto-créer un profil quand un utilisateur s'inscrit
create or replace function public.handle_new_user()
returns trigger
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce((new.raw_user_meta_data->>'role')::user_role, 'cashier')
  );
  return new;
end;
$$ language plpgsql;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helper: l'utilisateur courant est-il owner ?
create or replace function public.is_owner()
returns boolean
language sql security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner' and is_active = true
  );
$$;

-- ============================================================
-- TABLE: categories
-- ============================================================
create table public.categories (
  id uuid primary key default uuid_generate_v4(),
  name text not null unique,
  icon text not null default 'package',
  color text not null default '#1C1612',
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ============================================================
-- TABLE: products
-- ============================================================
create table public.products (
  id uuid primary key default uuid_generate_v4(),
  name text not null,
  barcode text unique,
  price_ttc numeric(10,2) not null check (price_ttc >= 0),
  vat_rate numeric(4,2) not null check (vat_rate in (0, 2.1, 5.5, 10, 20)),
  category_id uuid references public.categories(id) on delete set null,
  stock numeric(10,3) not null default 0,
  unit product_unit not null default 'piece',
  image_url text,
  icon text default '📦',
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create extension if not exists pg_trgm;
create index idx_products_barcode on public.products(barcode) where barcode is not null;
create index idx_products_category on public.products(category_id);
create index idx_products_active on public.products(is_active);
create index idx_products_name_trgm on public.products using gin (name gin_trgm_ops);

create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

-- ============================================================
-- TABLE: orders
-- ============================================================
create table public.orders (
  id uuid primary key default uuid_generate_v4(),
  code text not null unique,
  status order_status not null default 'draft',
  total_ht numeric(10,2) not null default 0,
  total_ttc numeric(10,2) not null default 0,
  total_vat numeric(10,2) not null default 0,
  vat_breakdown jsonb not null default '{}',
  payment_method payment_method,
  sumup_tx_code text,
  sumup_foreign_tx_id text unique,
  cashier_id uuid not null references public.profiles(id) on delete restrict,
  notes text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  updated_at timestamptz not null default now()
);

create index idx_orders_status on public.orders(status);
create index idx_orders_cashier on public.orders(cashier_id);
create index idx_orders_created_at on public.orders(created_at desc);
create index idx_orders_sumup_tx on public.orders(sumup_foreign_tx_id) where sumup_foreign_tx_id is not null;

create trigger orders_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

-- Génération automatique du code commande type "CMD-2026-0001"
create sequence if not exists order_code_seq;

create or replace function public.generate_order_code()
returns trigger as $$
begin
  if new.code is null or new.code = '' then
    new.code := 'CMD-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('order_code_seq')::text, 4, '0');
  end if;
  return new;
end;
$$ language plpgsql;

create trigger orders_generate_code before insert on public.orders
  for each row execute function public.generate_order_code();

-- ============================================================
-- TABLE: order_items
-- Snapshot des produits au moment de la vente (le nom et le prix
-- sont figés pour que les anciens tickets restent corrects même
-- si le produit est modifié plus tard)
-- ============================================================
create table public.order_items (
  id uuid primary key default uuid_generate_v4(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name_snapshot text not null,
  product_barcode_snapshot text,
  qty numeric(10,3) not null check (qty > 0),
  unit product_unit not null,
  unit_price_ttc numeric(10,2) not null,
  vat_rate numeric(4,2) not null,
  line_total_ttc numeric(10,2) not null,
  line_total_ht numeric(10,2) not null,
  line_vat_amount numeric(10,2) not null,
  created_at timestamptz not null default now()
);

create index idx_order_items_order on public.order_items(order_id);
create index idx_order_items_product on public.order_items(product_id);

-- ============================================================
-- VUE: stats par jour (pour l'écran Accueil)
-- ============================================================
create or replace view public.daily_stats as
select
  date_trunc('day', created_at)::date as day,
  count(*)::int as orders_count,
  coalesce(sum(total_ttc), 0)::numeric(12,2) as revenue_ttc,
  coalesce(sum(total_vat), 0)::numeric(12,2) as vat_collected
from public.orders
where status = 'paid'
group by 1;

-- ============================================================
-- ROW-LEVEL SECURITY
-- Tous les utilisateurs connectés voient les données de la
-- boutique. Seul le owner peut gérer les utilisateurs et
-- modifier les produits.
-- ============================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- ---- profiles ----
create policy "profiles: lecture par tous les connectés"
  on public.profiles for select
  to authenticated using (true);

create policy "profiles: chacun peut maj son propre profil"
  on public.profiles for update
  to authenticated using (auth.uid() = id);

create policy "profiles: owner peut tout faire"
  on public.profiles for all
  to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---- categories ----
create policy "categories: lecture pour tous les connectés"
  on public.categories for select to authenticated using (true);

create policy "categories: owner peut écrire"
  on public.categories for all
  to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---- products ----
create policy "products: lecture pour tous les connectés"
  on public.products for select to authenticated using (true);

create policy "products: owner peut écrire"
  on public.products for all
  to authenticated using (public.is_owner()) with check (public.is_owner());

-- ---- orders ----
create policy "orders: lecture pour tous les connectés"
  on public.orders for select to authenticated using (true);

create policy "orders: les caissiers créent leurs commandes"
  on public.orders for insert
  to authenticated
  with check (cashier_id = auth.uid());

create policy "orders: maj par le caissier ou le owner"
  on public.orders for update
  to authenticated
  using (cashier_id = auth.uid() or public.is_owner())
  with check (cashier_id = auth.uid() or public.is_owner());

create policy "orders: owner peut supprimer"
  on public.orders for delete
  to authenticated using (public.is_owner());

-- ---- order_items ----
create policy "order_items: lecture pour tous les connectés"
  on public.order_items for select to authenticated using (true);

create policy "order_items: insertion via la commande parente"
  on public.order_items for insert
  to authenticated
  with check (
    exists (
      select 1 from public.orders o
      where o.id = order_id
      and (o.cashier_id = auth.uid() or public.is_owner())
    )
  );

create policy "order_items: maj/suppr par owner"
  on public.order_items for all
  to authenticated using (public.is_owner()) with check (public.is_owner());

-- ============================================================
-- DONNÉES DE DÉMARRAGE
-- ============================================================
insert into public.categories (name, icon, color, sort_order) values
  ('Viandes', 'beef', '#962B30', 1),
  ('Épices', 'sparkles', '#B87333', 2),
  ('Boissons', 'coffee', '#556B2F', 3),
  ('Cosmétiques', 'flask', '#785186', 4)
on conflict (name) do nothing;
