"use server";

import { z } from "zod";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import {
  hashSecret, verifySecret, normalizeAnswer,
  isValidPinFormat, isWeakPin,
} from "@/lib/pin";
import {
  buildPinCookieValue, PIN_COOKIE_NAME, PIN_COOKIE_OPTIONS,
} from "@/lib/pin-session";
import { logEvent } from "@/lib/audit";

// Politique anti-bruteforce :
// - 5 essais consécutifs ratés → verrou progressif
// - Le verrou augmente la durée à chaque palier suivant
function lockDurationForAttempts(attempts: number): number {
  if (attempts < 5) return 0;
  if (attempts < 8) return 60_000;        // 1 min
  if (attempts < 12) return 5 * 60_000;   // 5 min
  return 30 * 60_000;                      // 30 min
}

async function getOwnerProfile() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié" as const };
  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("id, role, pin_hash, security_question, security_answer_hash, pin_failed_attempts, pin_locked_until")
    .eq("id", user.id)
    .single();
  if (profileErr || !profile) return { error: "Profil introuvable" as const };
  if (profile.role !== "owner") return { error: "Réservé aux gérants" as const };
  return { ok: true as const, supabase, user, profile };
}

async function setPinVerifiedCookie(userId: string) {
  const value = await buildPinCookieValue(userId);
  const store = await cookies();
  store.set(PIN_COOKIE_NAME, value, PIN_COOKIE_OPTIONS);
}

/* ============================================================================
   1) Setup initial : owner sans PIN configuré
   ============================================================================ */

const setupSchema = z.object({
  pin: z.string(),
  confirmPin: z.string(),
  question: z.string().trim().min(4, "Question trop courte").max(200),
  answer: z.string().trim().min(2, "Réponse trop courte").max(200),
});

export async function setupPin(input: z.infer<typeof setupSchema>): Promise<
  { error: string } | { success: true }
> {
  const parsed = setupSchema.safeParse(input);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { error: first?.message ?? "Champs invalides" };
  }
  const { pin, confirmPin, question, answer } = parsed.data;

  if (!isValidPinFormat(pin)) return { error: "Le PIN doit être 4 chiffres" };
  if (pin !== confirmPin) return { error: "Les deux PIN ne correspondent pas" };
  if (isWeakPin(pin)) return { error: "PIN trop évident — choisis une combinaison moins simple" };

  const guard = await getOwnerProfile();
  if ("error" in guard) return { error: guard.error as string };
  const { supabase, profile } = guard;

  if (profile.pin_hash) {
    return { error: "Un PIN est déjà configuré. Utilise « modifier le PIN »." };
  }

  const pinHash = hashSecret(pin);
  const answerHash = hashSecret(normalizeAnswer(answer));

  const { error: updErr } = await supabase
    .from("profiles")
    .update({
      pin_hash: pinHash,
      pin_set_at: new Date().toISOString(),
      security_question: question,
      security_answer_hash: answerHash,
      pin_failed_attempts: 0,
      pin_locked_until: null,
    })
    .eq("id", profile.id);
  if (updErr) return { error: updErr.message };

  await setPinVerifiedCookie(profile.id);
  await logEvent("pin.setup", { profile_id: profile.id });
  return { success: true };
}

/* ============================================================================
   2) Vérification du PIN au login (ou rechallenge actions sensibles)
   ============================================================================ */

const verifySchema = z.object({ pin: z.string() });

export async function verifyPin(input: z.infer<typeof verifySchema>): Promise<
  { error: string; lockedUntil?: string; remaining?: number } | { success: true }
> {
  const parsed = verifySchema.safeParse(input);
  if (!parsed.success) return { error: "PIN invalide" };
  const { pin } = parsed.data;

  if (!isValidPinFormat(pin)) return { error: "Le PIN doit être 4 chiffres" };

  const guard = await getOwnerProfile();
  if ("error" in guard) return { error: guard.error as string };
  const { supabase, profile } = guard;

  if (!profile.pin_hash) {
    return { error: "Aucun PIN configuré. Crée-le d'abord." };
  }

  // Vérouillage actif ?
  if (profile.pin_locked_until && new Date(profile.pin_locked_until) > new Date()) {
    return {
      error: "Trop d'essais ratés. Réessaie plus tard.",
      lockedUntil: profile.pin_locked_until,
    };
  }

  const ok = verifySecret(pin, profile.pin_hash);
  if (!ok) {
    const newAttempts = (profile.pin_failed_attempts ?? 0) + 1;
    const lockMs = lockDurationForAttempts(newAttempts);
    const lockedUntil = lockMs > 0 ? new Date(Date.now() + lockMs).toISOString() : null;

    await supabase
      .from("profiles")
      .update({
        pin_failed_attempts: newAttempts,
        pin_locked_until: lockedUntil,
      })
      .eq("id", profile.id);

    await logEvent("pin.failed", {
      profile_id: profile.id,
      attempts: newAttempts,
      locked_until: lockedUntil,
    });

    if (lockedUntil) {
      return {
        error: "Trop d'essais ratés. Compte verrouillé temporairement.",
        lockedUntil,
      };
    }
    const remaining = Math.max(0, 5 - newAttempts);
    return {
      error: remaining > 0
        ? `PIN incorrect. Encore ${remaining} essai${remaining > 1 ? "s" : ""} avant verrouillage.`
        : "PIN incorrect.",
      remaining,
    };
  }

  // Succès → reset compteur, pose le cookie
  await supabase
    .from("profiles")
    .update({ pin_failed_attempts: 0, pin_locked_until: null })
    .eq("id", profile.id);
  await setPinVerifiedCookie(profile.id);
  await logEvent("pin.verified", { profile_id: profile.id });
  return { success: true };
}

/* ============================================================================
   3) Reset via question secrète
   ============================================================================ */

export async function getSecurityQuestion(): Promise<
  { error: string } | { question: string }
> {
  const guard = await getOwnerProfile();
  if ("error" in guard) return { error: guard.error as string };
  const { profile } = guard;
  if (!profile.security_question) return { error: "Aucune question secrète configurée." };
  return { question: profile.security_question };
}

const resetSchema = z.object({
  answer: z.string().trim().min(1, "Réponse requise").max(200),
  newPin: z.string(),
  confirmPin: z.string(),
});

export async function resetPinViaQuestion(input: z.infer<typeof resetSchema>): Promise<
  { error: string } | { success: true }
> {
  const parsed = resetSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Champs invalides" };
  }
  const { answer, newPin, confirmPin } = parsed.data;

  if (!isValidPinFormat(newPin)) return { error: "Le PIN doit être 4 chiffres" };
  if (newPin !== confirmPin) return { error: "Les deux PIN ne correspondent pas" };
  if (isWeakPin(newPin)) return { error: "PIN trop évident — choisis une combinaison moins simple" };

  const guard = await getOwnerProfile();
  if ("error" in guard) return { error: guard.error as string };
  const { supabase, profile } = guard;

  if (!profile.security_answer_hash) {
    return { error: "Aucune question secrète configurée." };
  }

  // Verrouillage actif ? On bloque aussi le reset pour ne pas contourner.
  if (profile.pin_locked_until && new Date(profile.pin_locked_until) > new Date()) {
    return { error: "Compte verrouillé. Réessaie plus tard." };
  }

  const okAnswer = verifySecret(normalizeAnswer(answer), profile.security_answer_hash);
  if (!okAnswer) {
    // Mêmes pénalités que pour un mauvais PIN — sinon la question
    // devient une voie de bruteforce parallèle.
    const newAttempts = (profile.pin_failed_attempts ?? 0) + 1;
    const lockMs = lockDurationForAttempts(newAttempts);
    const lockedUntil = lockMs > 0 ? new Date(Date.now() + lockMs).toISOString() : null;
    await supabase
      .from("profiles")
      .update({ pin_failed_attempts: newAttempts, pin_locked_until: lockedUntil })
      .eq("id", profile.id);
    await logEvent("pin.reset_failed", {
      profile_id: profile.id,
      attempts: newAttempts,
      locked_until: lockedUntil,
    });
    return { error: "Réponse incorrecte." };
  }

  const newPinHash = hashSecret(newPin);
  const { error: updErr } = await supabase
    .from("profiles")
    .update({
      pin_hash: newPinHash,
      pin_set_at: new Date().toISOString(),
      pin_failed_attempts: 0,
      pin_locked_until: null,
    })
    .eq("id", profile.id);
  if (updErr) return { error: updErr.message };

  await setPinVerifiedCookie(profile.id);
  await logEvent("pin.reset_via_question", { profile_id: profile.id });
  return { success: true };
}

/* ============================================================================
   4) Changement volontaire du PIN (owner connaît son PIN actuel)
   ============================================================================ */

const changeSchema = z.object({
  currentPin: z.string(),
  newPin: z.string(),
  confirmPin: z.string(),
  // Optionnel : MAJ aussi la question/réponse si l'owner veut tout changer
  newQuestion: z.string().trim().max(200).optional(),
  newAnswer: z.string().trim().max(200).optional(),
});

export async function changePin(input: z.infer<typeof changeSchema>): Promise<
  { error: string } | { success: true }
> {
  const parsed = changeSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Champs invalides" };
  const { currentPin, newPin, confirmPin, newQuestion, newAnswer } = parsed.data;

  if (!isValidPinFormat(newPin)) return { error: "Le nouveau PIN doit être 4 chiffres" };
  if (newPin !== confirmPin) return { error: "Les deux PIN ne correspondent pas" };
  if (isWeakPin(newPin)) return { error: "PIN trop évident" };
  if (newPin === currentPin) return { error: "Le nouveau PIN doit être différent de l'ancien" };

  const guard = await getOwnerProfile();
  if ("error" in guard) return { error: guard.error as string };
  const { supabase, profile } = guard;

  if (!profile.pin_hash) return { error: "Aucun PIN configuré." };
  if (!verifySecret(currentPin, profile.pin_hash)) {
    return { error: "PIN actuel incorrect." };
  }

  const updates: Record<string, unknown> = {
    pin_hash: hashSecret(newPin),
    pin_set_at: new Date().toISOString(),
    pin_failed_attempts: 0,
    pin_locked_until: null,
  };
  if (newQuestion && newAnswer) {
    if (newQuestion.length < 4) return { error: "Nouvelle question trop courte" };
    if (newAnswer.length < 2) return { error: "Nouvelle réponse trop courte" };
    updates.security_question = newQuestion;
    updates.security_answer_hash = hashSecret(normalizeAnswer(newAnswer));
  }

  const { error: updErr } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", profile.id);
  if (updErr) return { error: updErr.message };

  await setPinVerifiedCookie(profile.id);
  await logEvent("pin.changed", { profile_id: profile.id, also_question: !!newQuestion });
  return { success: true };
}
