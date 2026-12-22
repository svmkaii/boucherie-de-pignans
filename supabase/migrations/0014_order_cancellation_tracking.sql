-- ============================================================
-- Migration 0014 — Traçabilité des annulations de commandes
-- ============================================================
-- Ajoute trois colonnes sur public.orders pour conserver qui a
-- annulé une commande, à quel moment, et pour quelle raison.
--
-- Le passage de status à 'cancelled' est déjà loggé automatique-
-- ment via le trigger orders_audit (log_order_event, cf. 0005).
-- Cette migration complète l'information directement sur la ligne
-- de la commande, ce qui simplifie l'affichage du ticket et les
-- exports comptables sans avoir à requêter le journal.
--
-- Annuler une commande 'paid' reste interdit par le trigger
-- forbid_canonical_update (NF525). Cette migration ne change
-- aucune règle d'inaltérabilité.
-- ============================================================

alter table public.orders
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references public.profiles(id) on delete set null,
  add column if not exists cancellation_reason text;

comment on column public.orders.cancelled_at is
  'Date/heure d''annulation. NULL tant que status != cancelled.';
comment on column public.orders.cancelled_by is
  'Profil qui a annulé la commande (NULL si annulation système).';
comment on column public.orders.cancellation_reason is
  'Motif libre saisi à l''annulation (optionnel).';

-- Index utile pour les rapports "tickets annulés sur la période"
create index if not exists idx_orders_cancelled_at
  on public.orders(cancelled_at desc)
  where cancelled_at is not null;
