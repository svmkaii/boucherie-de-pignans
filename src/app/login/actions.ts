"use server";

import { z } from "zod";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/audit";

const emailSchema = z.string().trim().toLowerCase().email("Adresse email invalide");

/**
 * Demande un mail de réinitialisation Supabase pour un email — UNIQUEMENT si
 * cet email correspond à un compte `owner` actif. Pour les caissiers, on
 * renvoie volontairement un succès "neutre" (pas de mail envoyé) pour ne
 * pas révéler quelles adresses sont gérantes (anti-énumération).
 *
 * - L'éligibilité est checkée côté serveur via la RPC `is_owner_email_eligible`
 *   (SECURITY DEFINER, restreinte au service_role).
 * - Le mail est envoyé via le client Supabase standard (pas admin) pour
 *   utiliser le template SMTP configuré.
 * - Toutes les tentatives sont loggées dans le JET, qu'elles aient mené ou
 *   non à un envoi de mail (cf. trace d'enquête en cas d'incident).
 */
export async function requestPasswordReset(rawEmail: string): Promise<
  { success: true } | { error: string }
> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Email invalide" };
  }
  const email = parsed.data;

  // Vérifie côté serveur que c'est bien un owner actif. On ne renvoie
  // jamais cette info au client — succès neutre dans tous les cas.
  let eligible = false;
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("is_owner_email_eligible", { p_email: email });
    if (error) {
      console.error("[reset] rpc error:", error.message);
    } else {
      eligible = data === true;
    }
  } catch (e) {
    console.error("[reset] rpc threw:", e);
  }

  // Log neutre — utile pour détecter du scrapping.
  await logEvent("auth.reset_requested", { email, eligible });

  if (!eligible) {
    // Faux succès — on retourne la même chose que pour un envoi réel.
    return { success: true };
  }

  // Envoi du mail via le SDK standard (utilise le SMTP du projet Supabase
  // et son template "Reset Password"). redirectTo doit pointer sur la page
  // qui finalise le reset (où l'utilisateur saisit son nouveau mot de passe).
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  try {
    const supabase = await createClient();
    // redirectTo doit pointer sur le handler /auth/confirm — c'est lui qui
    // consomme le token_hash, écrit les cookies de session, puis envoie sur
    // /reset-password. La page elle-même n'a alors plus à parser de hash.
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${appUrl}/auth/confirm?next=/reset-password`,
    });
    if (resetErr) {
      console.error("[reset] supabase send error:", resetErr.message);
      // On ne signale pas au client — l'erreur est probablement liée
      // au rate-limit Supabase (3 mails / heure / email par défaut).
    }
  } catch (e) {
    console.error("[reset] send threw:", e);
  }

  return { success: true };
}
