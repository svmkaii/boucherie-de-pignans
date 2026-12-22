-- ============================================================
-- NOQTA POS — Migration 0012
-- Gestion du stock réel
--
-- Objectif :
--   1. Décrémenter automatiquement `products.stock` quand une
--      commande passe en `paid` (cash immédiat ou retour SumUp).
--   2. Émettre un événement `stock.depleted` dans le JET quand
--      un produit tombe à 0 (utilisé pour les notifications
--      côté gérant et l'audit NF525).
--   3. Fournir une RPC `check_stock_availability(items)` que la
--      server action `initiateCheckout` appelle avant de créer
--      la commande, pour donner un message clair au caissier.
--
-- Note NF525 :
--   La modification de products.stock n'est PAS protégée par
--   protect_paid_order/_items (stock n'est ni un champ financier
--   ni un champ d'un order signé). Une vente reste signée et
--   immuable, seul le compteur de stock bouge.
-- ============================================================

-- ============================================================
-- TRIGGER decrement_stock_on_paid
-- AFTER UPDATE on orders, transition vers `paid`.
-- Idempotent : ne s'exécute qu'à la transition fraîche.
-- ============================================================
create or replace function public.decrement_stock_on_paid()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  r record;
  v_new_stock numeric(10,3);
  v_actor_role text;
begin
  if new.status <> 'paid' then return new; end if;
  if old.status = 'paid' then return new; end if;

  -- Verrou par tenant pour sérialiser les décréments simultanés
  perform pg_advisory_xact_lock(hashtext('stock_decrement:' || new.tenant_id::text));

  select role::text into v_actor_role from public.profiles where id = auth.uid();

  for r in
    select oi.product_id, oi.qty, oi.product_name_snapshot
      from public.order_items oi
     where oi.order_id = new.id and oi.product_id is not null
  loop
    update public.products
       set stock = greatest(0, stock - r.qty),
           updated_at = now()
     where id = r.product_id
       and tenant_id = new.tenant_id
    returning stock into v_new_stock;

    -- Si on vient de passer à 0, on log un événement de rupture
    if v_new_stock is not null and v_new_stock = 0 then
      insert into public.tech_events (tenant_id, actor_user_id, actor_role, kind, payload)
      values (
        new.tenant_id,
        auth.uid(),
        v_actor_role,
        'stock.depleted',
        jsonb_build_object(
          'product_id', r.product_id,
          'product_name', r.product_name_snapshot,
          'order_id', new.id,
          'order_code', new.code,
          'qty_sold', r.qty
        )
      );
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists orders_decrement_stock on public.orders;
create trigger orders_decrement_stock
  after update of status on public.orders
  for each row execute function public.decrement_stock_on_paid();

-- ============================================================
-- RPC check_stock_availability
-- Reçoit un tableau JSONB [{product_id, qty}, ...] et renvoie
-- la liste des produits dont le stock dispo est insuffisant.
-- Appelée par initiateCheckout AVANT de créer la commande.
--
-- Retourne 0 ligne quand tout est OK.
-- ============================================================
create or replace function public.check_stock_availability(items jsonb)
returns table(
  product_id uuid,
  product_name text,
  requested_qty numeric,
  available_stock numeric
)
language plpgsql security definer set search_path = public
as $$
begin
  return query
  select
    p.id,
    p.name,
    (item->>'qty')::numeric as requested_qty,
    p.stock as available_stock
  from jsonb_array_elements(items) as item
  join public.products p on p.id = (item->>'product_id')::uuid
  where p.tenant_id = public.current_tenant_id()
    and p.is_active = true
    and p.stock < (item->>'qty')::numeric;
end;
$$;

grant execute on function public.check_stock_availability(jsonb) to authenticated;

-- ============================================================
-- VUE out_of_stock_products
-- Liste des produits actifs avec stock = 0 pour le tenant
-- courant. Utilisée par la bannière de notification côté gérant.
-- ============================================================
create or replace view public.out_of_stock_products
  with (security_invoker = true)
as
select id, tenant_id, name, icon, category_id, updated_at
  from public.products
 where is_active = true
   and stock <= 0;
