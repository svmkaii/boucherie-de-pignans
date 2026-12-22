-- ============================================================
-- NOQTA POS — Migration 0009
-- Phase 3 : Traçabilité des exports FEC
--
-- L'export FEC lui-même (le fichier .txt 18 colonnes) est généré
-- côté Next.js (formatage UTF-8 BOM, virgule décimale française,
-- mapping comptable boucherie). Cette migration ajoute la table
-- d'historique des exports : on garde une trace inaltérable de
-- chaque export effectué (période, hash SHA-256 du fichier,
-- nombre de lignes, total, demandeur). Indispensable en cas de
-- contrôle DGFIP : on peut prouver quand l'export a été produit
-- et qu'il n'a pas été modifié depuis.
-- ============================================================

create table public.fec_exports (
  id uuid primary key default uuid_generate_v4(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,

  period_start date not null,
  period_end date not null,

  -- Métadonnées du fichier généré
  file_name text not null,            -- ex: 12345678901234FEC20261231.txt
  file_size_bytes int not null,
  line_count int not null,            -- lignes d'écritures (hors entête)
  sha256 text not null,               -- hash SHA-256 hex du fichier complet (entête + écritures)

  -- Synthèse des données incluses
  total_orders_count int not null,
  total_ttc numeric(14,2) not null,

  -- Métadonnées de l'export
  requested_by uuid references auth.users(id),
  requested_at timestamptz not null default now(),

  constraint fec_exports_period_order check (period_end >= period_start)
);

create index idx_fec_exports_tenant_period on public.fec_exports(tenant_id, period_end desc);
create index idx_fec_exports_requested_at on public.fec_exports(requested_at desc);

-- ============================================================
-- Trigger : append-only
-- ============================================================
create or replace function public.protect_fec_export()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Un export FEC est inaltérable (NF525). Ni UPDATE ni DELETE possible.';
end;
$$;

drop trigger if exists fec_exports_deny_update on public.fec_exports;
create trigger fec_exports_deny_update
  before update on public.fec_exports
  for each row execute function public.protect_fec_export();

drop trigger if exists fec_exports_deny_delete on public.fec_exports;
create trigger fec_exports_deny_delete
  before delete on public.fec_exports
  for each row execute function public.protect_fec_export();

-- ============================================================
-- Trigger : audit JET (fec.exported)
-- ============================================================
create or replace function public.log_fec_export_event()
returns trigger
language plpgsql
security definer set search_path = public, extensions
as $$
declare
  v_actor_role text;
begin
  select role::text into v_actor_role from public.profiles where id = auth.uid();
  insert into public.tech_events (tenant_id, actor_user_id, actor_role, kind, payload)
  values (new.tenant_id, auth.uid(), v_actor_role, 'fec.exported', jsonb_build_object(
    'fec_export_id', new.id,
    'period_start', new.period_start,
    'period_end', new.period_end,
    'file_name', new.file_name,
    'file_size_bytes', new.file_size_bytes,
    'line_count', new.line_count,
    'sha256', new.sha256,
    'total_orders_count', new.total_orders_count,
    'total_ttc', new.total_ttc
  ));
  return new;
end;
$$;

drop trigger if exists fec_exports_audit on public.fec_exports;
create trigger fec_exports_audit
  after insert on public.fec_exports
  for each row execute function public.log_fec_export_event();

-- ============================================================
-- RLS sur fec_exports
-- Lecture : owner du tenant uniquement
-- Insertion : owner du tenant uniquement (la route Next.js owner-only le force déjà)
-- Update/Delete : interdits par triggers
-- ============================================================
alter table public.fec_exports enable row level security;

create policy "fec_exports: lecture par owner du tenant"
  on public.fec_exports for select to authenticated
  using (public.is_owner() and tenant_id = public.current_tenant_id());

create policy "fec_exports: insertion par owner du tenant"
  on public.fec_exports for insert to authenticated
  with check (public.is_owner() and tenant_id = public.current_tenant_id());
