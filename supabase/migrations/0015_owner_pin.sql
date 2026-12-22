-- ============================================================
-- Migration 0015 — PIN gérant + question secrète (2FA owner)
-- ============================================================
-- Ajoute sur profiles les champs nécessaires pour exiger un PIN
-- 4 chiffres en plus du login Supabase pour les comptes `owner`.
--
-- Sécurité :
--  - pin_hash et security_answer_hash ne stockent JAMAIS la valeur
--    en clair — ce sont des dérivations scrypt avec salt aléatoire,
--    calculées côté Node (cf. src/lib/pin.ts).
--  - Une contrainte CHECK garantit qu'on ne peut pas stocker un
--    pin_hash sans avoir aussi configuré la question/réponse de
--    récupération (sinon on aurait un PIN sans moyen de reset).
--  - pin_failed_attempts + pin_locked_until permettent un verrou
--    progressif après plusieurs essais ratés (anti-bruteforce).
-- ============================================================

alter table public.profiles
  add column if not exists pin_hash text,
  add column if not exists pin_set_at timestamptz,
  add column if not exists security_question text,
  add column if not exists security_answer_hash text,
  add column if not exists pin_failed_attempts smallint not null default 0,
  add column if not exists pin_locked_until timestamptz;

comment on column public.profiles.pin_hash is
  'Hash scrypt du PIN 4 chiffres. NULL = pas de PIN configuré.';
comment on column public.profiles.security_question is
  'Question de récupération choisie par l''owner (en clair).';
comment on column public.profiles.security_answer_hash is
  'Hash scrypt de la réponse normalisée (lowercase, sans accents, trim).';
comment on column public.profiles.pin_failed_attempts is
  'Compteur d''essais ratés consécutifs ; remis à 0 après succès.';
comment on column public.profiles.pin_locked_until is
  'Si > now(), le PIN est verrouillé (anti-bruteforce). NULL sinon.';

-- Cohérence : pas de PIN sans moyen de récupération.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_pin_recovery_set_chk'
  ) then
    alter table public.profiles
      add constraint profiles_pin_recovery_set_chk
      check (
        pin_hash is null
        or (security_question is not null and security_answer_hash is not null)
      );
  end if;
end$$;

-- RLS : un owner ne peut lire/écrire QUE ses propres champs PIN.
-- Les policies existantes sur profiles couvrent déjà SELECT/UPDATE
-- sur sa propre ligne ; on s'appuie dessus. Aucun endroit côté app
-- n'expose pin_hash dans un SELECT *, donc pas de fuite indirecte.
