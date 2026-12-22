-- ============================================================
-- NOQTA POS — Migration 0010
-- Phase 4 : Archivage PDF des tickets
--
-- Objectif :
--   - Pouvoir produire un PDF du ticket pour le client (mail,
--     impression, archivage perso) ET conserver une copie
--     immuable côté serveur.
--   - PAS de modification de la table orders (les orders payés
--     sont protégés par le trigger protect_paid_order — on ne
--     peut pas leur ajouter pdf_archived_at sans casser
--     l'immutabilité).
--   - Solution : table satellite pdf_archives (append-only) +
--     bucket Supabase Storage privé.
--
-- Structure du chemin Storage :
--   tickets/{tenant_id}/{YYYY}/{MM}/{order_code}.pdf
--
-- Le chemin embarque tenant_id en première position pour
-- pouvoir filtrer en RLS via (storage.foldername(name))[1].
-- ============================================================

-- ============================================================
-- TABLE: pdf_archives
-- ============================================================
create table public.pdf_archives (
  id uuid primary key default uuid_generate_v4(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  storage_path text not null,
  sha256 text not null,
  file_size_bytes int not null,
  archived_at timestamptz not null default now(),
  archived_by uuid references auth.users(id),

  -- Un PDF par order : la première génération est définitive
  constraint pdf_archives_unique_order unique (order_id),
  -- Pas de chemin orphelin / dupliqué
  constraint pdf_archives_unique_path unique (storage_path)
);

create index idx_pdf_archives_tenant on public.pdf_archives(tenant_id, archived_at desc);

-- ============================================================
-- Trigger : append-only
-- ============================================================
create or replace function public.protect_pdf_archive()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Une archive PDF est inaltérable (NF525). Ni UPDATE ni DELETE possible.';
end;
$$;

drop trigger if exists pdf_archives_deny_update on public.pdf_archives;
create trigger pdf_archives_deny_update
  before update on public.pdf_archives
  for each row execute function public.protect_pdf_archive();

drop trigger if exists pdf_archives_deny_delete on public.pdf_archives;
create trigger pdf_archives_deny_delete
  before delete on public.pdf_archives
  for each row execute function public.protect_pdf_archive();

-- ============================================================
-- Trigger : audit JET (ticket.pdf_archived)
-- ============================================================
create or replace function public.log_pdf_archive_event()
returns trigger
language plpgsql
security definer set search_path = public, extensions
as $$
declare
  v_actor_role text;
  v_order_code text;
begin
  select role::text into v_actor_role from public.profiles where id = auth.uid();
  select code into v_order_code from public.orders where id = new.order_id;

  insert into public.tech_events (tenant_id, actor_user_id, actor_role, kind, payload)
  values (new.tenant_id, auth.uid(), v_actor_role, 'ticket.pdf_archived', jsonb_build_object(
    'pdf_archive_id', new.id,
    'order_id', new.order_id,
    'order_code', v_order_code,
    'storage_path', new.storage_path,
    'sha256', new.sha256,
    'file_size_bytes', new.file_size_bytes
  ));
  return new;
end;
$$;

drop trigger if exists pdf_archives_audit on public.pdf_archives;
create trigger pdf_archives_audit
  after insert on public.pdf_archives
  for each row execute function public.log_pdf_archive_event();

-- ============================================================
-- RLS sur pdf_archives
-- Lecture : tout authentifié du tenant
-- Insertion : tout authentifié du tenant (la route fait l'archivage)
-- ============================================================
alter table public.pdf_archives enable row level security;

create policy "pdf_archives: lecture par tenant"
  on public.pdf_archives for select to authenticated
  using (tenant_id = public.current_tenant_id());

create policy "pdf_archives: insertion par tenant"
  on public.pdf_archives for insert to authenticated
  with check (tenant_id = public.current_tenant_id());

-- ============================================================
-- BUCKET STORAGE: tickets
-- Privé, max 5MB par fichier, MIME application/pdf uniquement
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'tickets',
  'tickets',
  false,
  5242880,                              -- 5 MiB
  array['application/pdf']
)
on conflict (id) do nothing;

-- ============================================================
-- Policies storage.objects pour le bucket 'tickets'
-- Le chemin est tenant_id/YYYY/MM/CMD-XXXX-XXXX.pdf
-- → (storage.foldername(name))[1] est le tenant_id en str
-- ============================================================

-- Lecture : tout authentifié dont c'est le tenant
drop policy if exists "tickets: lecture par tenant" on storage.objects;
create policy "tickets: lecture par tenant"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'tickets'
    and (storage.foldername(name))[1] = public.current_tenant_id()::text
  );

-- Insertion : tout authentifié dont c'est le tenant (la route est
-- la seule à uploader, mais on filtre par tenant_id quand même)
drop policy if exists "tickets: insertion par tenant" on storage.objects;
create policy "tickets: insertion par tenant"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'tickets'
    and (storage.foldername(name))[1] = public.current_tenant_id()::text
  );

-- Pas de policy UPDATE/DELETE → rejeté (le service_role peut le
-- faire en cas de purge légitime, mais le client ne peut pas).
