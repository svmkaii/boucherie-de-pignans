-- ============================================================
-- NOQTA POS — Migration 0008
-- Phase 2 : Clôtures Z (journalières / mensuelles / annuelles)
--
-- NF525 — Articles 286-I-3 bis du CGI :
--   "Clôtures de période" : à fréquence au moins annuelle, le
--   logiciel doit produire un état récapitulatif daté, sécurisé
--   (chaîné, signé), inaltérable, comportant les cumuls de
--   période ET les cumuls "grand total" (depuis la mise en
--   service du logiciel), avec une numérotation séquentielle.
--
-- Choix d'implémentation :
--   - 3 types : daily, monthly, annual. Indépendants entre eux
--     (une clôture mensuelle n'exige pas que toutes les clôtures
--     journalières du mois aient été faites — pratique pour le
--     gérant qui peut faire ses clôtures fiscales sans suivre
--     les daily).
--   - Période exprimée en dates (period_start / period_end,
--     bornes inclusives). Conversion vers Europe/Paris pour la
--     comparaison contre paid_at (timestamptz).
--   - Idempotence : on ne peut pas clôturer 2 fois la même
--     période (unique sur tenant_id, kind, period_start, period_end).
--   - Inviolabilité : append-only (no UPDATE, no DELETE).
--   - Avant de clôturer, on lance verify_order_chain. Si la chaîne
--     est cassée, on REFUSE la clôture et on log chain.broken.
--   - Le sequence_no est incrémenté par tenant ET par kind
--     (chaîne séparée daily / monthly / annual).
-- ============================================================

-- ============================================================
-- TABLE: closures
-- ============================================================
create table public.closures (
  id uuid primary key default uuid_generate_v4(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  kind text not null check (kind in ('daily', 'monthly', 'annual')),

  -- Bornes de période (inclusives, exprimées en dates locales Europe/Paris)
  period_start date not null,
  period_end date not null,

  -- Snapshot des totaux de la période
  total_orders_count int not null default 0,
  total_ttc numeric(12,2) not null default 0,
  total_ht numeric(12,2) not null default 0,
  total_vat numeric(12,2) not null default 0,
  vat_breakdown jsonb not null default '{}'::jsonb,           -- { "5.5": 12.34, "20": 5.67 }
  payment_breakdown jsonb not null default '{}'::jsonb,       -- { "cash": 8, "sumup": 12 }

  -- Cumuls "grand total" depuis la mise en service (NF525)
  grand_total_orders_count bigint not null default 0,
  grand_total_ttc numeric(14,2) not null default 0,
  grand_total_ht numeric(14,2) not null default 0,
  grand_total_vat numeric(14,2) not null default 0,

  -- Bornes de la chaîne d'orders incluse dans cette clôture
  first_order_sequence_no bigint,
  last_order_sequence_no bigint,

  -- Vérification de la chaîne d'orders au moment de la clôture
  chain_intact boolean not null,

  -- Chaînage
  sequence_no bigint not null,
  prev_hash text not null,
  row_hash text not null,
  signature text not null,
  signed_at timestamptz not null default now(),

  -- Métadonnées
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),

  -- Contrainte : on ne peut pas clôturer 2 fois la même période
  constraint closures_unique_period unique (tenant_id, kind, period_start, period_end),
  -- Le sequence_no est unique par tenant + kind
  constraint closures_unique_sequence unique (tenant_id, kind, sequence_no),
  -- period_end doit être >= period_start
  constraint closures_period_order check (period_end >= period_start)
);

create index idx_closures_tenant_kind on public.closures(tenant_id, kind, period_end desc);
create index idx_closures_signed_at on public.closures(signed_at desc);

-- ============================================================
-- HELPER : compute_closure_canonical
-- Sérialisation déterministe d'une clôture pour le hashing.
-- ============================================================
create or replace function public.compute_closure_canonical(c public.closures)
returns text
language sql immutable
set search_path = public, extensions
as $$
  select
    c.tenant_id::text || '|' ||
    c.kind || '|' ||
    c.period_start::text || '|' ||
    c.period_end::text || '|' ||
    c.sequence_no::text || '|' ||
    c.total_orders_count::text || '|' ||
    c.total_ttc::text || '|' ||
    c.total_ht::text || '|' ||
    c.total_vat::text || '|' ||
    coalesce(c.vat_breakdown::text, '{}') || '|' ||
    coalesce(c.payment_breakdown::text, '{}') || '|' ||
    c.grand_total_orders_count::text || '|' ||
    c.grand_total_ttc::text || '|' ||
    c.grand_total_ht::text || '|' ||
    c.grand_total_vat::text || '|' ||
    coalesce(c.first_order_sequence_no::text, '') || '|' ||
    coalesce(c.last_order_sequence_no::text, '') || '|' ||
    c.chain_intact::text;
$$;

-- ============================================================
-- TRIGGER chain_closure
-- BEFORE INSERT : signe la clôture (sequence_no, prev_hash, row_hash).
-- ============================================================
create or replace function public.chain_closure()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
declare
  v_prev_hash text;
  v_prev_seq bigint;
  v_canonical text;
begin
  perform pg_advisory_xact_lock(hashtext('closure_chain:' || new.tenant_id::text || ':' || new.kind));

  -- Dernier maillon pour ce tenant + kind
  select sequence_no, row_hash
    into v_prev_seq, v_prev_hash
    from public.closures
    where tenant_id = new.tenant_id and kind = new.kind
    order by sequence_no desc
    limit 1;

  new.sequence_no := coalesce(v_prev_seq, 0) + 1;
  new.prev_hash := coalesce(v_prev_hash, 'GENESIS');

  v_canonical := public.compute_closure_canonical(new);
  new.row_hash := encode(extensions.digest(new.prev_hash || '|' || v_canonical, 'sha256'), 'hex');
  new.signature := new.row_hash;
  new.signed_at := now();
  return new;
end;
$$;

drop trigger if exists closures_chain on public.closures;
create trigger closures_chain
  before insert on public.closures
  for each row execute function public.chain_closure();

-- ============================================================
-- TRIGGER protect_closure
-- Append-only : aucune modification ni suppression possible.
-- ============================================================
create or replace function public.protect_closure()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Une clôture est inaltérable (NF525). Ni UPDATE ni DELETE possible.';
end;
$$;

drop trigger if exists closures_deny_update on public.closures;
create trigger closures_deny_update
  before update on public.closures
  for each row execute function public.protect_closure();

drop trigger if exists closures_deny_delete on public.closures;
create trigger closures_deny_delete
  before delete on public.closures
  for each row execute function public.protect_closure();

-- ============================================================
-- TRIGGER d'audit JET pour les clôtures
-- Loggué AFTER INSERT (la clôture vient d'être signée).
-- ============================================================
create or replace function public.log_closure_event()
returns trigger
language plpgsql
security definer set search_path = public, extensions
as $$
declare
  v_actor_role text;
begin
  select role::text into v_actor_role from public.profiles where id = auth.uid();
  insert into public.tech_events (tenant_id, actor_user_id, actor_role, kind, payload)
  values (new.tenant_id, auth.uid(), v_actor_role, 'closure.created', jsonb_build_object(
    'closure_id', new.id,
    'kind', new.kind,
    'period_start', new.period_start,
    'period_end', new.period_end,
    'sequence_no', new.sequence_no,
    'total_orders_count', new.total_orders_count,
    'total_ttc', new.total_ttc,
    'grand_total_ttc', new.grand_total_ttc,
    'chain_intact', new.chain_intact,
    'row_hash', new.row_hash
  ));
  return new;
end;
$$;

drop trigger if exists closures_audit on public.closures;
create trigger closures_audit
  after insert on public.closures
  for each row execute function public.log_closure_event();

-- ============================================================
-- RLS sur closures
-- Lecture : owner du tenant
-- Insertion : interdite directement (passe par close_period)
-- Update/Delete : interdits (triggers)
-- ============================================================
alter table public.closures enable row level security;

create policy "closures: lecture par owner du tenant"
  on public.closures for select to authenticated
  using (public.is_owner() and tenant_id = public.current_tenant_id());

-- Pas de policy INSERT pour le rôle authenticated : seul close_period
-- (security definer) peut insérer, ce qui garantit que la fonction
-- est l'unique chemin de création (totaux et chain_intact recalculés
-- par le serveur, pas par le client).

-- ============================================================
-- FONCTION close_period
-- Owner-only. Idempotente. Vérifie la chaîne d'orders avant.
-- Calcule les totaux période + grand total. Insère la clôture.
-- Renvoie la clôture créée (ou l'existante si idempotent hit).
-- ============================================================
create or replace function public.close_period(
  p_kind text,
  p_period_start date,
  p_period_end date
)
returns public.closures
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_tenant_id uuid;
  v_existing public.closures;
  v_chain record;
  v_total_orders int := 0;
  v_total_ttc numeric(12,2) := 0;
  v_total_ht numeric(12,2) := 0;
  v_total_vat numeric(12,2) := 0;
  v_vat_breakdown jsonb := '{}'::jsonb;
  v_payment_breakdown jsonb := '{}'::jsonb;
  v_grand_total_orders bigint := 0;
  v_grand_total_ttc numeric(14,2) := 0;
  v_grand_total_ht numeric(14,2) := 0;
  v_grand_total_vat numeric(14,2) := 0;
  v_first_seq bigint;
  v_last_seq bigint;
  v_inserted public.closures;
  v_lo timestamptz;
  v_hi timestamptz;
  v_actor_role text;
begin
  -- Authentification + autorisation
  v_tenant_id := public.current_tenant_id();
  if v_tenant_id is null then
    raise exception 'Non authentifié ou tenant non résolu';
  end if;
  if not coalesce(public.is_owner(), false) then
    raise exception 'Accès refusé : seul un gérant peut clôturer une période';
  end if;

  if p_kind not in ('daily', 'monthly', 'annual') then
    raise exception 'kind invalide : %', p_kind;
  end if;
  if p_period_end < p_period_start then
    raise exception 'period_end (%) doit être >= period_start (%)', p_period_end, p_period_start;
  end if;

  -- Idempotence : si la clôture existe déjà, la renvoyer
  select * into v_existing from public.closures
    where tenant_id = v_tenant_id
      and kind = p_kind
      and period_start = p_period_start
      and period_end = p_period_end;
  if v_existing.id is not null then
    return v_existing;
  end if;

  -- Vérifier l'intégrité de la chaîne d'orders avant de signer
  select * into v_chain from public.verify_order_chain(v_tenant_id);
  if v_chain.total_broken > 0 then
    -- Log et refus
    select role::text into v_actor_role from public.profiles where id = auth.uid();
    insert into public.tech_events (tenant_id, actor_user_id, actor_role, kind, payload)
    values (v_tenant_id, auth.uid(), v_actor_role, 'closure.refused_broken_chain', jsonb_build_object(
      'kind', p_kind,
      'period_start', p_period_start,
      'period_end', p_period_end,
      'total_signed', v_chain.total_signed,
      'total_broken', v_chain.total_broken,
      'first_broken_sequence_no', v_chain.first_broken_sequence_no
    ));
    raise exception 'Clôture refusée : chaîne cassée (% ticket(s) cassé(s) sur %). Vérifie le journal.',
      v_chain.total_broken, v_chain.total_signed;
  end if;

  -- Bornes timestamptz pour la comparaison contre paid_at
  -- Une journée Europe/Paris commence à 00:00 locale et finit à 23:59:59.999 locale.
  v_lo := (p_period_start::text || ' 00:00:00')::timestamp at time zone 'Europe/Paris';
  v_hi := ((p_period_end + 1)::text || ' 00:00:00')::timestamp at time zone 'Europe/Paris';

  -- Totaux période (orders paid uniquement, paid_at ∈ [v_lo, v_hi[)
  select
    coalesce(count(*), 0),
    coalesce(sum(total_ttc), 0),
    coalesce(sum(total_ht), 0),
    coalesce(sum(total_vat), 0),
    coalesce(min(sequence_no), null),
    coalesce(max(sequence_no), null)
  into v_total_orders, v_total_ttc, v_total_ht, v_total_vat, v_first_seq, v_last_seq
  from public.orders
  where tenant_id = v_tenant_id
    and status = 'paid'
    and paid_at >= v_lo
    and paid_at < v_hi;

  -- VAT breakdown agrégé (somme par taux)
  select coalesce(jsonb_object_agg(rate, total), '{}'::jsonb)
  into v_vat_breakdown
  from (
    select kv.key as rate, sum((kv.value)::numeric)::numeric(12,2) as total
    from public.orders o,
         jsonb_each_text(o.vat_breakdown) kv
    where o.tenant_id = v_tenant_id
      and o.status = 'paid'
      and o.paid_at >= v_lo
      and o.paid_at < v_hi
    group by kv.key
  ) agg;

  -- Payment breakdown : nombre d'orders par payment_method
  select coalesce(jsonb_object_agg(payment_method, cnt), '{}'::jsonb)
  into v_payment_breakdown
  from (
    select coalesce(payment_method::text, 'unknown') as payment_method, count(*)::int as cnt
    from public.orders
    where tenant_id = v_tenant_id
      and status = 'paid'
      and paid_at >= v_lo
      and paid_at < v_hi
    group by payment_method
  ) agg;

  -- Grand totals (depuis le début, tous orders paid de ce tenant)
  select
    coalesce(count(*), 0),
    coalesce(sum(total_ttc), 0),
    coalesce(sum(total_ht), 0),
    coalesce(sum(total_vat), 0)
  into v_grand_total_orders, v_grand_total_ttc, v_grand_total_ht, v_grand_total_vat
  from public.orders
  where tenant_id = v_tenant_id
    and status = 'paid';

  -- Insertion (le trigger chain_closure signe automatiquement)
  insert into public.closures (
    tenant_id, kind, period_start, period_end,
    total_orders_count, total_ttc, total_ht, total_vat,
    vat_breakdown, payment_breakdown,
    grand_total_orders_count, grand_total_ttc, grand_total_ht, grand_total_vat,
    first_order_sequence_no, last_order_sequence_no,
    chain_intact, sequence_no, prev_hash, row_hash, signature,
    created_by
  ) values (
    v_tenant_id, p_kind, p_period_start, p_period_end,
    v_total_orders, v_total_ttc, v_total_ht, v_total_vat,
    v_vat_breakdown, v_payment_breakdown,
    v_grand_total_orders, v_grand_total_ttc, v_grand_total_ht, v_grand_total_vat,
    v_first_seq, v_last_seq,
    true,
    0, '', '', '',  -- valeurs temporaires, écrasées par le trigger chain_closure
    auth.uid()
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

-- ============================================================
-- FONCTION verify_closure_chain
-- Rejoue la chaîne des clôtures d'un type donné.
-- ============================================================
create or replace function public.verify_closure_chain(
  p_tenant_id uuid default null,
  p_kind text default 'daily'
)
returns table(
  tenant_id uuid,
  kind text,
  total_signed int,
  total_broken int,
  first_broken_sequence_no bigint,
  last_row_hash text
)
language plpgsql security definer set search_path = public, extensions
as $$
declare
  v_tenant_id uuid;
  v_total int := 0;
  v_broken int := 0;
  v_first_broken_seq bigint;
  v_prev_hash text := 'GENESIS';
  v_expected text;
  v_last_hash text;
  r public.closures%rowtype;
begin
  if p_tenant_id is null then
    v_tenant_id := public.current_tenant_id();
  else
    if p_tenant_id <> public.current_tenant_id() and not coalesce(public.is_owner(), false) then
      raise exception 'Accès refusé pour la vérification de chaîne de clôtures';
    end if;
    v_tenant_id := p_tenant_id;
  end if;

  if p_kind not in ('daily', 'monthly', 'annual') then
    raise exception 'kind invalide : %', p_kind;
  end if;

  for r in
    select * from public.closures
    where closures.tenant_id = v_tenant_id and closures.kind = p_kind
    order by sequence_no asc
  loop
    v_total := v_total + 1;
    v_expected := encode(extensions.digest(v_prev_hash || '|' || public.compute_closure_canonical(r), 'sha256'), 'hex');
    if r.row_hash <> v_expected then
      v_broken := v_broken + 1;
      if v_first_broken_seq is null then
        v_first_broken_seq := r.sequence_no;
      end if;
    end if;
    v_prev_hash := r.row_hash;
    v_last_hash := r.row_hash;
  end loop;

  return query select v_tenant_id, p_kind, v_total, v_broken, v_first_broken_seq, v_last_hash;
end;
$$;
