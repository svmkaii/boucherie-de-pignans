-- ============================================================
-- 0015_realtime_publication_extend.sql
-- Étend la publication Supabase Realtime aux tables dont la
-- modification peut faire disparaître une notification du
-- panneau de la cloche : tenants (infos légales), closures
-- (clôture Z journalière), backup_archives (backup généré).
--
-- Sans cela, le composant `notifications-bell.tsx` ne reçoit
-- pas d'event live quand l'utilisateur règle un de ces soucis
-- → le badge reste affiché jusqu'au prochain polling 60 s.
--
-- Idempotent : on retire d'abord la table si elle y est déjà,
-- puis on la rajoute. Sûr à ré-exécuter.
-- ============================================================

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  -- tenants : SIRET, TVA, APE, adresse → règle phase5_tenant_legal_info
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tenants'
  ) then
    alter publication supabase_realtime drop table public.tenants;
  end if;
  alter publication supabase_realtime add table public.tenants;

  -- closures : clôture journalière → règle phase7_daily_closure_freshness
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'closures'
  ) then
    alter publication supabase_realtime drop table public.closures;
  end if;
  alter publication supabase_realtime add table public.closures;

  -- backup_archives : nouveau backup → règle phase7_backup_freshness
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'backup_archives'
  ) then
    alter publication supabase_realtime drop table public.backup_archives;
  end if;
  alter publication supabase_realtime add table public.backup_archives;
end$$;
