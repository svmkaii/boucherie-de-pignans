-- ============================================================
-- NOQTA POS — Migration 0011
-- Phase 6 : Traçabilité des sauvegardes chiffrées
--
-- Contexte :
--   Plan Supabase Free → pas de Point-In-Time Recovery (PITR).
--   Si la base disparaît (suppression accidentelle, faillite
--   Supabase, attaque), on perd les 6 ans de données comptables
--   exigés par NF525. La parade est un dump chiffré côté app
--   téléchargé et conservé par le gérant (clé USB / cloud perso).
--
--   Cette table trace les exports : on garde le hash SHA-256
--   du fichier chiffré (pas le mot de passe !) pour pouvoir
--   prouver qu'un backup a bien été produit à telle date avec
--   tel contenu, et permettre à un cron mensuel de vérifier
--   ultérieurement l'intégrité.
-- ============================================================

create table public.backup_archives (
  id uuid primary key default uuid_generate_v4(),
  tenant_id uuid not null references public.tenants(id) on delete restrict,

  file_name text not null,
  file_size_bytes int not null,

  -- Hash SHA-256 du fichier CHIFFRÉ (pas du JSON clair).
  -- Permet de vérifier qu'un fichier de backup que le gérant
  -- ramène n'a pas été altéré entre l'export et la restauration.
  sha256 text not null,

  -- Synthèse du contenu, utile pour valider visuellement avant
  -- restauration. Ne contient AUCUNE donnée sensible.
  content_summary jsonb not null default '{}',

  -- Métadonnées
  requested_by uuid references auth.users(id),
  requested_at timestamptz not null default now()
);

create index idx_backup_archives_tenant on public.backup_archives(tenant_id, requested_at desc);

-- ============================================================
-- Trigger : append-only
-- ============================================================
create or replace function public.protect_backup_archive()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Une trace de sauvegarde est inaltérable (NF525). Ni UPDATE ni DELETE possible.';
end;
$$;

drop trigger if exists backup_archives_deny_update on public.backup_archives;
create trigger backup_archives_deny_update
  before update on public.backup_archives
  for each row execute function public.protect_backup_archive();

drop trigger if exists backup_archives_deny_delete on public.backup_archives;
create trigger backup_archives_deny_delete
  before delete on public.backup_archives
  for each row execute function public.protect_backup_archive();

-- ============================================================
-- Trigger : audit JET (backup.requested)
-- ============================================================
create or replace function public.log_backup_event()
returns trigger
language plpgsql
security definer set search_path = public, extensions
as $$
declare
  v_actor_role text;
begin
  select role::text into v_actor_role from public.profiles where id = auth.uid();
  insert into public.tech_events (tenant_id, actor_user_id, actor_role, kind, payload)
  values (new.tenant_id, auth.uid(), v_actor_role, 'backup.requested', jsonb_build_object(
    'backup_archive_id', new.id,
    'file_name', new.file_name,
    'file_size_bytes', new.file_size_bytes,
    'sha256', new.sha256,
    'content_summary', new.content_summary
  ));
  return new;
end;
$$;

drop trigger if exists backup_archives_audit on public.backup_archives;
create trigger backup_archives_audit
  after insert on public.backup_archives
  for each row execute function public.log_backup_event();

-- ============================================================
-- RLS sur backup_archives
-- Lecture / Insertion : owner du tenant uniquement
-- ============================================================
alter table public.backup_archives enable row level security;

create policy "backup_archives: lecture par owner du tenant"
  on public.backup_archives for select to authenticated
  using (public.is_owner() and tenant_id = public.current_tenant_id());

create policy "backup_archives: insertion par owner du tenant"
  on public.backup_archives for insert to authenticated
  with check (public.is_owner() and tenant_id = public.current_tenant_id());
