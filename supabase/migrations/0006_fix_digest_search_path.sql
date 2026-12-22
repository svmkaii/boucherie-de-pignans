-- ============================================================
-- NOQTA POS — Migration 0006
-- Fix : digest() introuvable dans les fonctions security definer
--
-- Cause :
--   Sur Supabase, pgcrypto vit dans le schéma `extensions`.
--   Les fonctions de la 0005 utilisaient `set search_path = public`
--   ou n'avaient aucun search_path explicite, ce qui rendait
--   `digest(...)` introuvable au moment de l'exécution du trigger
--   (le search_path effectif venant du process Postgres ne contient
--   pas `extensions` dans tous les contextes).
--
-- Symptôme :
--   - Log app : "function digest(text, unknown) does not exist"
--   - Paiement cash impossible (UPDATE orders → trigger orders_audit
--     → INSERT tech_events → chain_tech_event échoue → rollback).
--
-- Correction :
--   Qualifier explicitement `extensions.digest(...)` dans toutes
--   les fonctions concernées. Indépendant du search_path effectif.
-- ============================================================

-- ------------------------------------------------------------
-- chain_order : trigger BEFORE UPDATE sur orders
-- ------------------------------------------------------------
create or replace function public.chain_order()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare
  v_prev_hash text;
  v_prev_seq bigint;
  v_canonical text;
begin
  if new.status <> 'paid' then return new; end if;
  if old.status = 'paid' then return new; end if;

  perform pg_advisory_xact_lock(hashtext('order_chain:' || new.tenant_id::text));

  select sequence_no, row_hash
    into v_prev_seq, v_prev_hash
    from public.orders
    where tenant_id = new.tenant_id and sequence_no is not null
    order by sequence_no desc
    limit 1;

  new.sequence_no := coalesce(v_prev_seq, 0) + 1;
  new.prev_hash := coalesce(v_prev_hash, 'GENESIS');

  v_canonical := public.compute_order_canonical(new);
  new.row_hash := encode(extensions.digest(new.prev_hash || '|' || v_canonical, 'sha256'), 'hex');
  new.signature := new.row_hash;
  new.signed_at := now();
  return new;
end;
$$;

-- ------------------------------------------------------------
-- chain_tech_event : trigger BEFORE INSERT sur tech_events
-- ------------------------------------------------------------
create or replace function public.chain_tech_event()
returns trigger
language plpgsql
security definer set search_path = public, extensions
as $$
declare
  v_prev_hash text;
  v_prev_seq bigint;
  v_canonical text;
begin
  if new.tenant_id is null then
    new.tenant_id := public.current_tenant_id();
  end if;
  if new.tenant_id is null then
    raise exception 'tech_events.tenant_id non résolu (current_tenant_id null)';
  end if;

  perform pg_advisory_xact_lock(hashtext('jet_chain:' || new.tenant_id::text));

  select sequence_no, row_hash
    into v_prev_seq, v_prev_hash
    from public.tech_events
    where tenant_id = new.tenant_id
    order by sequence_no desc
    limit 1;

  new.sequence_no := coalesce(v_prev_seq, 0) + 1;
  new.prev_hash := coalesce(v_prev_hash, 'GENESIS');

  v_canonical := new.tenant_id::text || '|' ||
    new.sequence_no::text || '|' ||
    extract(epoch from new.occurred_at)::text || '|' ||
    coalesce(new.actor_user_id::text, '') || '|' ||
    coalesce(new.actor_role, '') || '|' ||
    new.kind || '|' ||
    coalesce(new.payload::text, '{}');

  new.row_hash := encode(extensions.digest(new.prev_hash || '|' || v_canonical, 'sha256'), 'hex');
  return new;
end;
$$;

-- ------------------------------------------------------------
-- verify_order_chain : rejouer la chaîne
-- ------------------------------------------------------------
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
  r record;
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
