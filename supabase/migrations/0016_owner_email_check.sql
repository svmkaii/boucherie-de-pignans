-- ============================================================
-- Migration 0016 — Vérification email owner pour reset password
-- ============================================================
-- Ajoute une fonction SQL qui dit si un email correspond à un compte
-- `owner` actif. Utilisée par la server action requestPasswordReset
-- pour n'envoyer le mail de récupération qu'aux gérants — les
-- caissiers doivent passer par leur gérant.
--
-- Sécurité :
--  - SECURITY DEFINER pour pouvoir lire `auth.users` (table protégée)
--  - search_path figé pour éviter les hijacks
--  - REVOKE de tout sauf service_role : l'appel se fait UNIQUEMENT
--    depuis le serveur via le SDK admin (jamais depuis le navigateur),
--    sinon on offrirait un oracle "cet email est-il gérant ?"
-- ============================================================

create or replace function public.is_owner_email_eligible(p_email text)
returns boolean
language sql
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from auth.users u
    join public.profiles p on p.id = u.id
    where lower(u.email) = lower(p_email)
      and p.role = 'owner'
      and p.is_active = true
  );
$$;

comment on function public.is_owner_email_eligible(text) is
  'true si l''email donné est celui d''un owner actif. Appel restreint au service_role.';

revoke all on function public.is_owner_email_eligible(text) from public;
revoke all on function public.is_owner_email_eligible(text) from anon;
revoke all on function public.is_owner_email_eligible(text) from authenticated;
-- service_role conserve l'accès par défaut.
