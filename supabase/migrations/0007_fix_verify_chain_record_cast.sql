-- ============================================================
-- NOQTA POS — Migration 0007
-- Fix : verify_order_chain "cannot cast type record to orders"
--
-- Cause :
--   `for r in select * from public.orders` déclare implicitement
--   `r` comme `record`. Or `compute_order_canonical(o public.orders)`
--   attend strictement le type `public.orders`. Le cast implicite
--   record → orders n'est pas autorisé en PL/pgSQL.
--
-- Correction :
--   Déclarer `r public.orders%rowtype` pour que la boucle
--   produise des lignes typées orders, directement passables
--   à compute_order_canonical sans cast.
-- ============================================================

create or replace function public.verify_order_chain(p_tenant_id uuid default null)
returns table(
  tenant_id uuid,
  total_signed int,
  total_broken int,
  first_broken_sequence_no bigint,
  first_broken_order_code text,
  last_row_hash text
)
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_tenant_id uuid;
  v_total int := 0;
  v_broken int := 0;
  v_first_broken_seq bigint;
  v_first_broken_code text;
  v_prev_hash text := 'GENESIS';
  v_expected text;
  v_last_hash text;
  r public.orders%rowtype;
begin
  if p_tenant_id is null then
    v_tenant_id := public.current_tenant_id();
  else
    if p_tenant_id <> public.current_tenant_id() and not coalesce(public.is_owner(), false) then
      raise exception 'Accès refusé pour la vérification de chaîne';
    end if;
    v_tenant_id := p_tenant_id;
  end if;

  for r in
    select * from public.orders
    where orders.tenant_id = v_tenant_id and sequence_no is not null
    order by sequence_no asc
  loop
    v_total := v_total + 1;
    v_expected := encode(extensions.digest(v_prev_hash || '|' || public.compute_order_canonical(r), 'sha256'), 'hex');
    if r.row_hash <> v_expected then
      v_broken := v_broken + 1;
      if v_first_broken_seq is null then
        v_first_broken_seq := r.sequence_no;
        v_first_broken_code := r.code;
      end if;
    end if;
    v_prev_hash := r.row_hash;
    v_last_hash := r.row_hash;
  end loop;

  return query select v_tenant_id, v_total, v_broken, v_first_broken_seq, v_first_broken_code, v_last_hash;
end;
$$;
