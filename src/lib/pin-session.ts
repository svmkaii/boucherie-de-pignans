// Cookie de session "PIN vérifié" pour les owners.
//
// Format : `${userId}.${verifiedAtMs}.${hmacSha256Hex}`
//   - userId           : UUID du profil owner concerné (lié à l'utilisateur)
//   - verifiedAtMs     : timestamp ms de la vérification
//   - hmacSha256Hex    : HMAC-SHA256(payload, secret) — empêche la forge
//
// Choix d'implémentation Web Crypto (et non node:crypto) pour que la même
// fonction de vérification soit utilisable dans `middleware.ts` (Edge runtime).
// Le secret HMAC vient de PIN_COOKIE_SECRET ou retombe sur SUPABASE_SERVICE_ROLE_KEY.

const COOKIE_NAME = "noqta_pin";

function getSecret(): string {
  return (
    process.env.PIN_COOKIE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "dev-pin-secret-change-me"
  );
}

function bufToHex(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, "0");
  return s;
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function constantTimeEq(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmacSign(payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(getSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return bufToHex(sig);
}

export interface PinCookieValue {
  userId: string;
  verifiedAt: Date;
}

/**
 * Vérifie un cookie brut et retourne ses données s'il est valide pour `userId`.
 * Renvoie null si manquant, mal formé, signature invalide, ou pour un autre user.
 */
export async function parsePinCookie(
  raw: string | undefined | null,
  expectedUserId: string,
): Promise<PinCookieValue | null> {
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [uid, tsStr, sigHex] = parts;
  if (uid !== expectedUserId) return null;

  const ts = parseInt(tsStr, 10);
  if (!Number.isFinite(ts)) return null;

  const expectedSigHex = await hmacSign(`${uid}.${tsStr}`);
  if (!constantTimeEq(hexToBytes(sigHex), hexToBytes(expectedSigHex))) return null;

  return { userId: uid, verifiedAt: new Date(ts) };
}

/**
 * Construit la valeur du cookie pour un userId donné, signée maintenant.
 * Les helpers d'écriture côté server actions s'occupent ensuite de l'attacher
 * via next/headers cookies().set().
 */
export async function buildPinCookieValue(userId: string): Promise<string> {
  const ts = Date.now().toString();
  const sig = await hmacSign(`${userId}.${ts}`);
  return `${userId}.${ts}.${sig}`;
}

export const PIN_COOKIE_NAME = COOKIE_NAME;

/**
 * Options communes pour le cookie PIN.
 *  - httpOnly      : pas accessible en JS client (anti-XSS)
 *  - sameSite lax  : pas envoyé sur cross-site requests
 *  - secure (prod) : HTTPS uniquement en production
 *  - pas de maxAge : cookie de session, expire à fermeture du navigateur
 */
export const PIN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

/** Combien de temps un PIN reste "frais" pour les actions sensibles (/admin/*). */
export const PIN_FRESH_MINUTES = 15;

export function isFreshPin(verifiedAt: Date | null | undefined): boolean {
  if (!verifiedAt) return false;
  return Date.now() - verifiedAt.getTime() < PIN_FRESH_MINUTES * 60_000;
}
