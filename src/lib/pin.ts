// Hash et vérification du PIN gérant + de la réponse à la question secrète.
//
// On utilise scrypt (node:crypto, server-only) avec un sel aléatoire 16 octets
// par valeur. Pas de dépendance externe (argon2/bcrypt) — scrypt natif est
// suffisant pour un PIN à 4 chiffres si on le combine à un verrou progressif
// après 5 essais ratés (cf. pin-actions.ts).
//
// Format de stockage compact PHC-like :
//   scrypt$<N>$<r>$<p>$<salt_hex>$<hash_hex>

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_N = 16384; // 2^14
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 32;
const SALT_LEN = 16;

export function hashSecret(plain: string): string {
  const salt = randomBytes(SALT_LEN);
  const derived = scryptSync(plain, salt, KEY_LEN, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P,
  });
  return [
    "scrypt",
    SCRYPT_N, SCRYPT_R, SCRYPT_P,
    salt.toString("hex"),
    derived.toString("hex"),
  ].join("$");
}

export function verifySecret(plain: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  try {
    const parts = stored.split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const N = parseInt(parts[1], 10);
    const r = parseInt(parts[2], 10);
    const p = parseInt(parts[3], 10);
    const salt = Buffer.from(parts[4], "hex");
    const expected = Buffer.from(parts[5], "hex");
    const computed = scryptSync(plain, salt, expected.length, { N, r, p });
    if (computed.length !== expected.length) return false;
    return timingSafeEqual(expected, computed);
  } catch {
    return false;
  }
}

/**
 * Normalise une réponse à la question secrète :
 *  - lowercase
 *  - retire les accents (NFD + suppression des combinings)
 *  - trim
 *  - réduit les espaces multiples à un seul
 *
 * → "Marguerite ", "marguerite", "MARGUERITE" et "Margüerite" matchent.
 */
export function normalizeAnswer(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

/** Format PIN attendu : exactement 4 chiffres décimaux. */
export function isValidPinFormat(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/**
 * Rejette les PIN trivialement faibles : "0000", "1234", "1111", etc.
 * On garde la liste courte — l'objectif n'est pas la sécurité absolue
 * (on n'a que 10⁴ combinaisons), mais éviter les choix "non-PIN".
 */
const BLOCKED_PINS = new Set([
  "0000", "1111", "2222", "3333", "4444", "5555",
  "6666", "7777", "8888", "9999",
  "1234", "4321", "0123", "9876", "1010", "2580", "1357", "2468",
]);

export function isWeakPin(pin: string): boolean {
  return BLOCKED_PINS.has(pin);
}
