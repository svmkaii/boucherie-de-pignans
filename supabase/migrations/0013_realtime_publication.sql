-- ============================================================
-- 0013_realtime_publication.sql
-- Ajoute orders et products à la publication Supabase Realtime
-- afin que la cloche de notifications puisse recevoir les
-- changements en direct (sans attendre le polling 60 s).
--
-- Idempotent : on retire d'abord les tables si elles y sont
-- déjà, puis on les rajoute. Sûr à ré-exécuter.
-- ============================================================

-- IF EXISTS n'est pas supporté par "alter publication ... drop table",
-- on passe donc par un DO block qui inspecte pg_publication_tables.
do $$
begin
  -- Supabase crée la publication `supabase_realtime` au démarrage.
  -- Si elle n'existe pas (cluster custom), on la crée vide.
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  -- orders : nouvelles ventes, paiements validés, statuts mis à jour
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime drop table public.orders;
  end if;
  alter publication supabase_realtime add table public.orders;

  -- products : changements de stock, codes-barres, activations
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'products'
  ) then
    alter publication supabase_realtime drop table public.products;
  end if;
  alter publication supabase_realtime add table public.products;
end$$;
