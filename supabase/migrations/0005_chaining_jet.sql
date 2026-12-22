-- ============================================================
-- NOQTA POS — Migration 0005
-- Phase 1 : Chaînage cryptographique des tickets + Journal
-- des Événements Techniques (JET)
--
-- NF525 — Articles 286-I-3 bis du CGI :
--   Inaltérabilité : un ticket payé ne peut plus être modifié.
--   Chaînage : chaque ticket signé contient le hash du précédent.
--   Journalisation : toute action sensible est tracée.
--
-- Mécanique :
--   - À l'instant T où un ticket passe en "paid", un trigger
--     calcule SHA-256(prev_hash || canonical_payload) et le stocke
--     dans orders.row_hash + sequence_no incrémenté par tenant.
--   - Toute tentative de modification ultérieure des champs
--     financiers d'un order paid lève une exception.
--   - tech_events est append-only : aucun UPDATE/DELETE possible.
-- ============================================================

-- ============================================================
-- ORDERS — colonnes de chaînage
-- ============================================================
alter table public.orders
  add column if not exists sequence_no bigint,
  add column if not exists prev_hash text,
  add column if not exists row_hash text,
  add column if not exists signature text,
  add column if not exists signed_at timestamptz;

create unique index if not exists idx_orders_tenant_sequence
  on public.orders(tenant_id, sequence_no)
  where sequence_no is not null;

-- Index pour vérifier rapidement la chaîne (parcours par ordre)
create index if not exists idx_orders_chain_walk
  on public.orders(tenant_id, sequence_no asc nulls last)
  where sequence_no is not null;

-- ============================================================
-- HELPER : compute_order_canonical
-- Sérialisation déterministe d'un ticket pour le hashing.
-- Inclut les order_items pour qu'une modification d'un item
-- (prix, quantité, produit) brise la chaîne.
-- ============================================================
create or replace function public.compute_order_canonical(o public.orders)
returns text
language sql stable
as $$
  with items_canonical as (
    select coalesce(string_agg(
      coalesce(oi.product_id::text, '') || '|' ||
      oi.product_name_snapshot || '|' ||
      oi.qty::text || '|' ||
      oi.unit::text || '|' ||
      oi.unit_price_ttc::text || '|' ||
      oi.vat_rate::text || '|' ||
      oi.line_total_ttc::text || '|' ||
      oi.line_total_ht::text || '|' ||
      oi.line_vat_amount::text,
      ';' order by oi.id
    ), '') as items_str
    from public.order_items oi where oi.order_id = o.id
  )
  select
    o.tenant_id::text || '|' ||
    o.code || '|' ||
    coalesce(o.sequence_no::text, '') || '|' ||
    o.status::text || '|' ||
    o.total_ht::text || '|' ||
    o.total_ttc::text || '|' ||
    o.total_vat::text || '|' ||
    coalesce(o.vat_breakdown::text, '{}') || '|' ||
    coalesce(o.payment_method::text, '') || '|' ||
    o.cashier_id::text || '|' ||
    extract(epoch from o.created_at)::text || '|' ||
    coalesce(extract(epoch from o.paid_at)::text, '') || '|' ||
    items_canonical.items_str
  from items_canonical;
$$;

-- ============================================================
-- TRIGGER chain_order
-- Signe le ticket à la transition vers status="paid".
-- Ne s'active QUE sur UPDATE → la signature dépend des items
-- (order_items insérés après l'order par l'app).
-- ============================================================
create or replace function public.chain_order()
returns trigger
language plpgsql
as $$
declare
  v_prev_hash text;
  v_prev_seq bigint;
  v_canonical text;
begin
  -- Ne signer que sur transition fresh vers "paid"
  if new.status <> 'paid' then return new; end if;
  if old.status = 'paid' then return new; end if;

  -- Verrou par tenant (deux ventes simultanées du même tenant ne se croisent pas)
  perform pg_advisory_xact_lock(hashtext('order_chain:' || new.tenant_id::text));

  -- Récupérer le dernier maillon de la chaîne pour ce tenant
  select sequence_no, row_hash
    into v_prev_seq, v_prev_hash
    from public.orders
    where tenant_id = new.tenant_id and sequence_no is not null
    order by sequence_no desc
    limit 1;

  new.sequence_no := coalesce(v_prev_seq, 0) + 1;
  new.prev_hash := coalesce(v_prev_hash, 'GENESIS');

  v_canonical := public.compute_order_canonical(new);
  new.row_hash := encode(digest(new.prev_hash || '|' || v_canonical, 'sha256'), 'hex');
  -- Phase 1 : signature == row_hash. Phase ultérieure ECDSA possible.
  new.signature := new.row_hash;
  new.signed_at := now();
  return new;
end;
$$;

drop trigger if exists orders_chain on public.orders;
create trigger orders_chain
  before update on public.orders
  for each row execute function public.chain_order();

-- ============================================================
-- TRIGGER protect_paid_order
-- Empêche la modification des champs financiers d'un ticket
-- déjà signé. Empêche aussi la suppression.
-- ============================================================
create or replace function public.protect_paid_order()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' and old.status = 'paid' then
    raise exception 'Suppression interdite sur ticket payé (NF525). Pour annuler, créer une commande inverse (refunded).';
  end if;

  if tg_op = 'UPDATE' and old.status = 'paid' then
    if new.tenant_id <> old.tenant_id
       or new.code <> old.code
       or new.sequence_no is distinct from old.sequence_no
       or new.prev_hash is distinct from old.prev_hash
       or new.row_hash is distinct from old.row_hash
       or new.signature is distinct from old.signature
       or new.signed_at is distinct from old.signed_at
       or new.total_ht <> old.total_ht
       or new.total_ttc <> old.total_ttc
       or new.total_vat <> old.total_vat
       or new.vat_breakdown::text <> old.vat_breakdown::text
       or new.payment_method is distinct from old.payment_method
       or new.cashier_id <> old.cashier_id
       or new.created_at <> old.created_at
       or new.paid_at is distinct from old.paid_at
    then
      raise exception 'Ticket immutable après paiement (NF525). Champ protégé modifié.';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists orders_protect_paid on public.orders;
create trigger orders_protect_paid
  before update or delete on public.orders
  for each row execute function public.protect_paid_order();

-- ============================================================
-- TRIGGER protect_paid_order_items
-- Empêche la modif des lignes d'un ticket payé.
-- ============================================================
create or replace function public.protect_paid_order_items()
returns trigger
language plpgsql
as $$
declare
  v_status order_status;
begin
  if tg_op = 'INSERT' then return new; end if;
  select status into v_status from public.orders
    where id = coalesce(new.order_id, old.order_id);
  if v_status = 'paid' then
    raise exception 'Lignes immutables après paiement (NF525).';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists order_items_protect on public.order_items;
create trigger order_items_protect
  before update or delete on public.order_items
  for each row execute function public.protect_paid_order_items();

-- ============================================================
-- TABLE: tech_events (JET — Journal Événements Techniques)
-- Append-only. Chaîné lui aussi (chaque event a son hash).
-- ============================================================
create table public.tech_events (
  id uuid primary key default uuid_generate_v4(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  occurred_at timestamptz not null default now(),
  actor_user_id uuid,
  actor_role text,
  kind text not null,
  payload jsonb not null default '{}',
  prev_hash text,
  row_hash text not null default '',
  sequence_no bigint not null default 0
);

create index idx_tech_events_tenant_seq on public.tech_events(tenant_id, sequence_no);
create index idx_tech_events_kind on public.tech_events(kind);
create index idx_tech_events_occurred_at on public.tech_events(occurred_at desc);

-- ============================================================
-- TRIGGER chain_tech_event
-- ============================================================
create or replace function public.chain_tech_event()
returns trigger
language plpgsql
security definer set search_path = public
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

  new.row_hash := encode(digest(new.prev_hash || '|' || v_canonical, 'sha256'), 'hex');
  return new;
end;
$$;

drop trigger if exists tech_events_chain on public.tech_events;
create trigger tech_events_chain
  before insert on public.tech_events
  for each row execute function public.chain_tech_event();

-- Append-only : interdire UPDATE/DELETE même au niveau trigger
create or replace function public.deny_tech_event_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Le journal d''événements techniques est append-only (NF525).';
end;
$$;

drop trigger if exists tech_events_deny_update on public.tech_events;
create trigger tech_events_deny_update
  before update on public.tech_events
  for each row execute function public.deny_tech_event_mutation();

drop trigger if exists tech_events_deny_delete on public.tech_events;
create trigger tech_events_deny_delete
  before delete on public.tech_events
  for each row execute function public.deny_tech_event_mutation();

-- ============================================================
-- RLS sur tech_events
-- Lecture : owner du tenant uniquement
-- Insertion : tout authentifié du tenant (via app, jamais directement)
-- ============================================================
alter table public.tech_events enable row level security;

create policy "tech_events: lecture par owner du tenant"
  on public.tech_events for select to authenticated
  using (public.is_owner() and tenant_id = public.current_tenant_id());

create policy "tech_events: insertion dans son tenant"
  on public.tech_events for insert to authenticated
  with check (tenant_id = public.current_tenant_id());

-- Pas de policy UPDATE/DELETE → rejeté en plus du trigger.

-- ============================================================
-- TRIGGER log_sensitive_change
-- Auto-log des changements sensibles dans tech_events.
-- Ne couvre PAS order_items (déjà couverts par hash de l'order).
-- Ne couvre PAS orders.update large (un cashier peut chercher
-- la commande, lire, etc. sans intention frauduleuse — on log
-- spécifiquement les transitions de status).
-- ============================================================
create or replace function public.log_sensitive_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_payload jsonb;
  v_kind text;
  v_actor_role text;
  v_tenant_id uuid;
begin
  v_kind := tg_table_name || '.' || lower(tg_op);
  v_tenant_id := coalesce(
    (case when tg_op <> 'DELETE' then (to_jsonb(new)->>'tenant_id')::uuid else null end),
    (case when tg_op <> 'INSERT' then (to_jsonb(old)->>'tenant_id')::uuid else null end)
  );

  if v_tenant_id is null then return coalesce(new, old); end if;

  if tg_op = 'INSERT' then
    v_payload := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_payload := jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new));
  else
    v_payload := to_jsonb(old);
  end if;

  select role::text into v_actor_role from public.profiles where id = auth.uid();

  insert into public.tech_events (tenant_id, actor_user_id, actor_role, kind, payload)
  values (v_tenant_id, auth.uid(), v_actor_role, v_kind, v_payload);

  return coalesce(new, old);
end;
$$;

-- Triggers d'audit
drop trigger if exists profiles_audit on public.profiles;
create trigger profiles_audit after insert or update or delete on public.profiles
  for each row execute function public.log_sensitive_change();

drop trigger if exists tenants_audit on public.tenants;
create trigger tenants_audit after update on public.tenants
  for each row execute function public.log_sensitive_change();

drop trigger if exists products_audit on public.products;
create trigger products_audit after update of price_ttc, vat_rate, name, is_active on public.products
  for each row execute function public.log_sensitive_change();

-- Sur orders : log la création + les transitions de status
create or replace function public.log_order_event()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_kind text;
  v_actor_role text;
  v_payload jsonb;
begin
  if tg_op = 'INSERT' then
    v_kind := 'order.created';
    v_payload := jsonb_build_object('order_id', new.id, 'code', new.code, 'total_ttc', new.total_ttc);
  elsif tg_op = 'UPDATE' and old.status is distinct from new.status then
    v_kind := 'order.status_change';
    v_payload := jsonb_build_object(
      'order_id', new.id, 'code', new.code,
      'from', old.status, 'to', new.status,
      'sequence_no', new.sequence_no, 'row_hash', new.row_hash
    );
  else
    return new;
  end if;

  select role::text into v_actor_role from public.profiles where id = auth.uid();
  insert into public.tech_events (tenant_id, actor_user_id, actor_role, kind, payload)
  values (new.tenant_id, auth.uid(), v_actor_role, v_kind, v_payload);
  return new;
end;
$$;

drop trigger if exists orders_audit on public.orders;
create trigger orders_audit after insert or update of status on public.orders
  for each row execute function public.log_order_event();

-- ============================================================
-- FONCTION verify_order_chain
-- Rejoue toute la chaîne d'un tenant et signale les cassures.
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
language plpgsql security definer set search_path = public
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
    v_expected := encode(digest(v_prev_hash || '|' || public.compute_order_canonical(r), 'sha256'), 'hex');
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
