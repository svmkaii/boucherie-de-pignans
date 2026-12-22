-- ============================================================
-- NOQTA POS — Migration 0004
-- Phase 0 : Multi-tenant
--
-- Ajoute la notion de "tenant" (un commerçant = un tenant).
-- Toutes les tables métier sont rattachées à un tenant_id.
-- Toutes les RLS policies filtrent par tenant_id pour empêcher
-- toute fuite de données entre commerçants.
--
-- Ce fichier wipe les commandes test existantes (uniquement 2
-- commandes datées du 04/05/2026, validation user du 04/05/2026).
-- ============================================================

-- ---------- WIPE COMMANDES TEST ----------
delete from public.order_items;
delete from public.orders;

-- ============================================================
-- TABLE: tenants
-- ============================================================
create table public.tenants (
  id uuid primary key default uuid_generate_v4(),
  raison_sociale text not null,
  forme_juridique text,
  adresse_ligne1 text,
  adresse_ligne2 text,
  code_postal text,
  ville text,
  pays text not null default 'France',
  siret text,
  tva_intra text,
  ape_naf text,
  email text,
  telephone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger tenants_updated_at before update on public.tenants
  for each row execute function public.set_updated_at();

-- Tenant initial pour la Boucherie de Pignans (les vrais champs
-- légaux seront saisis ensuite via la page admin /admin/tenant)
insert into public.tenants (id, raison_sociale, forme_juridique, ville)
values (
  '00000000-0000-0000-0000-000000000001',
  'Boucherie de Pignans',
  'À renseigner',
  'Pignans'
);

-- ============================================================
-- AJOUT tenant_id sur toutes les tables métier
-- ============================================================
alter table public.profiles    add column tenant_id uuid references public.tenants(id) on delete restrict;
alter table public.categories  add column tenant_id uuid references public.tenants(id) on delete restrict;
alter table public.products    add column tenant_id uuid references public.tenants(id) on delete restrict;
alter table public.orders      add column tenant_id uuid references public.tenants(id) on delete restrict;
alter table public.order_items add column tenant_id uuid references public.tenants(id) on delete restrict;

-- Backfill : tout l'existant rattaché au tenant initial
update public.profiles    set tenant_id = '00000000-0000-0000-0000-000000000001';
update public.categories  set tenant_id = '00000000-0000-0000-0000-000000000001';
update public.products    set tenant_id = '00000000-0000-0000-0000-000000000001';
update public.orders      set tenant_id = '00000000-0000-0000-0000-000000000001';
update public.order_items set tenant_id = '00000000-0000-0000-0000-000000000001';

alter table public.profiles    alter column tenant_id set not null;
alter table public.categories  alter column tenant_id set not null;
alter table public.products    alter column tenant_id set not null;
alter table public.orders      alter column tenant_id set not null;
alter table public.order_items alter column tenant_id set not null;

create index idx_profiles_tenant    on public.profiles(tenant_id);
create index idx_categories_tenant  on public.categories(tenant_id);
create index idx_products_tenant    on public.products(tenant_id);
create index idx_orders_tenant      on public.orders(tenant_id);
create index idx_order_items_tenant on public.order_items(tenant_id);

-- categories.name était unique global → doit être unique par tenant
alter table public.categories drop constraint if exists categories_name_key;
create unique index idx_categories_tenant_name on public.categories(tenant_id, name);

-- products.barcode était unique global → unique par tenant
alter table public.products drop constraint if exists products_barcode_key;
create unique index idx_products_tenant_barcode on public.products(tenant_id, barcode) where barcode is not null;

-- orders.code était unique global → unique par tenant
alter table public.orders drop constraint if exists orders_code_key;
create unique index idx_orders_tenant_code on public.orders(tenant_id, code);

-- orders.sumup_foreign_tx_id reste globalement unique (vraie contrainte SumUp)

-- ============================================================
-- HELPERS
-- ============================================================

-- Tenant courant (depuis le profil de auth.uid())
create or replace function public.current_tenant_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select tenant_id from public.profiles where id = auth.uid();
$$;

-- Trigger générique : si tenant_id null à l'insertion, le remplit
-- avec le tenant courant. Permet à l'app de ne pas spécifier
-- tenant_id à chaque insert.
create or replace function public.fill_tenant_id()
returns trigger
language plpgsql
as $$
begin
  if new.tenant_id is null then
    new.tenant_id := public.current_tenant_id();
  end if;
  return new;
end;
$$;

create trigger categories_fill_tenant  before insert on public.categories
  for each row execute function public.fill_tenant_id();
create trigger products_fill_tenant    before insert on public.products
  for each row execute function public.fill_tenant_id();
create trigger orders_fill_tenant      before insert on public.orders
  for each row execute function public.fill_tenant_id();
create trigger order_items_fill_tenant before insert on public.order_items
  for each row execute function public.fill_tenant_id();
-- profiles : tenant_id géré via handle_new_user() (cf. plus bas)

-- ============================================================
-- handle_new_user — désormais tenant-aware
-- Lit tenant_id depuis raw_user_meta_data ; fallback sur l'unique
-- tenant actif si exactement un (utile en mono-tenant initial).
-- ============================================================
create or replace function public.handle_new_user()
returns trigger
security definer set search_path = public
as $$
declare
  v_tenant_id uuid;
  v_tenant_count int;
begin
  v_tenant_id := nullif(new.raw_user_meta_data->>'tenant_id', '')::uuid;

  if v_tenant_id is null then
    select count(*) into v_tenant_count from public.tenants where is_active = true;
    if v_tenant_count = 1 then
      select id into v_tenant_id from public.tenants where is_active = true;
    end if;
  end if;

  if v_tenant_id is null then
    raise exception 'Cannot determine tenant_id for new user — pass via raw_user_meta_data.tenant_id';
  end if;

  insert into public.profiles (id, full_name, role, tenant_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce((new.raw_user_meta_data->>'role')::user_role, 'cashier'),
    v_tenant_id
  );
  return new;
end;
$$ language plpgsql;

-- ============================================================
-- generate_order_code — séquence par tenant + année
-- L'ancienne séquence globale order_code_seq devient inutile.
-- Format conservé : CMD-YYYY-NNNN (NNNN = compteur par tenant).
-- ============================================================
drop sequence if exists order_code_seq;

create or replace function public.generate_order_code()
returns trigger
language plpgsql
as $$
declare
  v_year text;
  v_seq int;
begin
  if new.code is not null and new.code <> '' then
    return new;
  end if;

  if new.tenant_id is null then
    new.tenant_id := public.current_tenant_id();
  end if;

  v_year := to_char(coalesce(new.created_at, now()), 'YYYY');

  -- verrou par tenant (pas global) : 2 tenants peuvent inserer en parallèle
  perform pg_advisory_xact_lock(hashtext('order_code_seq:' || new.tenant_id::text));

  select coalesce(max(
    case
      when split_part(code, '-', 2) = v_year
        then nullif(split_part(code, '-', 3), '')::int
      else 0
    end
  ), 0) + 1
  into v_seq
  from public.orders
  where tenant_id = new.tenant_id;

  new.code := 'CMD-' || v_year || '-' || lpad(v_seq::text, 4, '0');
  return new;
end;
$$;

-- L'ordre alphabétique des triggers BEFORE INSERT garantit que
-- orders_fill_tenant ('f') s'exécute avant orders_generate_code ('g').
-- (le trigger orders_generate_code reste créé par 0001_init.sql)

-- ============================================================
-- RLS — Réécriture complète avec filtrage par tenant_id
-- ============================================================

-- ---- profiles ----
drop policy if exists "profiles: lecture par tous les connectés" on public.profiles;
drop policy if exists "profiles: chacun peut maj son propre profil" on public.profiles;
drop policy if exists "profiles: owner peut tout faire" on public.profiles;

create policy "profiles: lecture du même tenant"
  on public.profiles for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "profiles: maj soi-même"
  on public.profiles for update to authenticated
  using (auth.uid() = id and tenant_id = public.current_tenant_id())
  with check (auth.uid() = id and tenant_id = public.current_tenant_id());

create policy "profiles: owner du tenant peut tout"
  on public.profiles for all to authenticated
  using (public.is_owner() and tenant_id = public.current_tenant_id())
  with check (public.is_owner() and tenant_id = public.current_tenant_id());

-- ---- categories ----
drop policy if exists "categories: lecture pour tous les connectés" on public.categories;
drop policy if exists "categories: owner peut écrire" on public.categories;

create policy "categories: lecture du même tenant"
  on public.categories for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "categories: owner peut écrire dans son tenant"
  on public.categories for all to authenticated
  using (public.is_owner() and tenant_id = public.current_tenant_id())
  with check (public.is_owner() and tenant_id = public.current_tenant_id());

-- ---- products ----
drop policy if exists "products: lecture pour tous les connectés" on public.products;
drop policy if exists "products: owner peut écrire" on public.products;
drop policy if exists "products: écriture autorisée" on public.products;

create policy "products: lecture du même tenant"
  on public.products for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "products: écriture dans son tenant"
  on public.products for all to authenticated
  using (public.can_write_products() and tenant_id = public.current_tenant_id())
  with check (public.can_write_products() and tenant_id = public.current_tenant_id());

-- ---- orders ----
drop policy if exists "orders: lecture pour tous les connectés" on public.orders;
drop policy if exists "orders: les caissiers créent leurs commandes" on public.orders;
drop policy if exists "orders: maj par le caissier ou le owner" on public.orders;
drop policy if exists "orders: owner peut supprimer" on public.orders;

create policy "orders: lecture du même tenant"
  on public.orders for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "orders: insertion par caissier dans son tenant"
  on public.orders for insert to authenticated
  with check (
    cashier_id = auth.uid()
    and tenant_id = public.current_tenant_id()
  );

create policy "orders: maj par caissier ou owner du tenant"
  on public.orders for update to authenticated
  using (
    tenant_id = public.current_tenant_id()
    and (cashier_id = auth.uid() or public.is_owner())
  )
  with check (
    tenant_id = public.current_tenant_id()
    and (cashier_id = auth.uid() or public.is_owner())
  );

create policy "orders: suppression par owner du tenant"
  on public.orders for delete to authenticated
  using (public.is_owner() and tenant_id = public.current_tenant_id());

-- ---- order_items ----
drop policy if exists "order_items: lecture pour tous les connectés" on public.order_items;
drop policy if exists "order_items: insertion via la commande parente" on public.order_items;
drop policy if exists "order_items: maj/suppr par owner" on public.order_items;

create policy "order_items: lecture du même tenant"
  on public.order_items for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "order_items: insertion via order parente du même tenant"
  on public.order_items for insert to authenticated
  with check (
    tenant_id = public.current_tenant_id()
    and exists (
      select 1 from public.orders o
      where o.id = order_id
        and o.tenant_id = public.current_tenant_id()
        and (o.cashier_id = auth.uid() or public.is_owner())
    )
  );

create policy "order_items: maj/suppr par owner du tenant"
  on public.order_items for all to authenticated
  using (public.is_owner() and tenant_id = public.current_tenant_id())
  with check (public.is_owner() and tenant_id = public.current_tenant_id());

-- ---- tenants ----
alter table public.tenants enable row level security;

create policy "tenants: lecture du sien"
  on public.tenants for select to authenticated
  using (id = public.current_tenant_id());

create policy "tenants: maj par owner du tenant"
  on public.tenants for update to authenticated
  using (id = public.current_tenant_id() and public.is_owner())
  with check (id = public.current_tenant_id() and public.is_owner());

-- pas d'INSERT ni DELETE via RLS : seul le service_role
-- (admin client, ex. signup d'un nouveau commerçant) peut créer/supprimer.

-- ============================================================
-- VUE: daily_stats — security_invoker pour respecter le RLS
-- ============================================================
drop view if exists public.daily_stats;
create view public.daily_stats
  with (security_invoker = true)
as
select
  tenant_id,
  date_trunc('day', created_at)::date as day,
  count(*)::int as orders_count,
  coalesce(sum(total_ttc), 0)::numeric(12,2) as revenue_ttc,
  coalesce(sum(total_vat), 0)::numeric(12,2) as vat_collected
from public.orders
where status = 'paid'
group by tenant_id, date_trunc('day', created_at)::date;
