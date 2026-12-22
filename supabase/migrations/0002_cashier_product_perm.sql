-- ============================================================
-- NOQTA POS — Migration 0002
-- Permission par caissier : gestion des produits
-- À exécuter dans le SQL Editor de Supabase
-- ============================================================

-- 1. Nouveau flag sur profiles
alter table public.profiles
  add column if not exists can_manage_products boolean not null default false;

-- 2. Helper : utilisateur courant peut-il écrire les produits ?
--    → owner actif OU caissier actif explicitement autorisé.
create or replace function public.can_write_products()
returns boolean
language sql security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and is_active = true
      and (role = 'owner' or can_manage_products = true)
  );
$$;

-- 3. Remplacement de la policy d'écriture sur products
drop policy if exists "products: owner peut écrire" on public.products;

create policy "products: écriture autorisée"
  on public.products for all
  to authenticated
  using (public.can_write_products())
  with check (public.can_write_products());
