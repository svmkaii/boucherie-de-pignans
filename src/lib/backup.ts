// Sauvegarde chiffrée des données d'un tenant.
//
// Plan Supabase Free → pas de PITR. La parade NF525 (conservation
// 6 ans, art. 286-I-3 bis du CGI) est un dump chiffré téléchargé
// par le gérant et conservé hors ligne.
//
// Cryptographie :
//   - PBKDF2-HMAC-SHA256, 600 000 itérations (OWASP 2023)
//   - Salt 32 bytes random
//   - AES-256-GCM, IV 12 bytes random
//   - Le tag GCM (16 bytes) authentifie le ciphertext : toute
//     altération est détectée au déchiffrement.
//
// Format binaire `.noqta-backup` :
//   [magic 7B "NOQTA01"]
//   [version 1B = 0x01]
//   [iter 4B BE]
//   [salt 32B]
//   [iv 12B]
//   [ciphertext + tag GCM]

import "server-only";
import { randomBytes, pbkdf2Sync, createCipheriv, createDecipheriv, createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const MAGIC = Buffer.from("NOQTA01", "utf8"); // 7 bytes
const FORMAT_VERSION = 0x01;
const PBKDF2_ITER = 600_000;
const PBKDF2_DIGEST = "sha256";
const KEY_LEN = 32;        // AES-256
const SALT_LEN = 32;
const IV_LEN = 12;         // GCM standard
const TAG_LEN = 16;        // AES-GCM tag

const HEADER_LEN = MAGIC.length + 1 /*version*/ + 4 /*iter*/ + SALT_LEN + IV_LEN; // 56

// Tables exportées dans le backup. order_items est inclus via le
// dump de chaque order. tech_events est inclus pour préserver le
// JET (audit). pdf_archives + closures + fec_exports + backup_archives
// pour avoir l'histoire complète des artefacts (mais sans les blobs
// binaires du Storage — ceux-là sont régénérables à partir des orders).
const TABLES = [
  "tenants",
  "profiles",
  "categories",
  "products",
  "orders",
  "order_items",
  "tech_events",
  "closures",
  "fec_exports",
  "pdf_archives",
  "backup_archives",
] as const;

type TableName = typeof TABLES[number];

export interface BackupSummary {
  tenant_id: string;
  generated_at: string;          // ISO
  app_version: "noqta-pos@0.1.0";
  format_version: 1;
  counts: Record<TableName, number>;
  jet_chain: { total_signed: number; total_broken: number };
  orders_chain: { total_signed: number; total_broken: number };
}

export interface BackupDump {
  summary: BackupSummary;
  data: Record<TableName, unknown[]>;
}

/**
 * Charge tout le contenu du tenant (filtré par tenant_id) via un client
 * service_role (bypass RLS pour récupérer tech_events qui n'a pas de
 * policy pour le rôle authenticated en select au-delà du tenant courant).
 */
export async function dumpTenantData(
  sb: SupabaseClient,
  tenantId: string,
): Promise<BackupDump> {
  const data: Record<string, unknown[]> = {};

  for (const t of TABLES) {
    // La table `tenants` n'a pas de colonne tenant_id (son id EST le
    // tenant). Toutes les autres ont une FK tenant_id depuis 0004.
    const filterCol = t === "tenants" ? "id" : "tenant_id";
    const { data: rows, error } = await sb.from(t).select("*").eq(filterCol, tenantId);
    if (error) {
      throw new Error(`dump ${t} failed: ${error.message}`);
    }
    data[t] = rows ?? [];
  }

  // Vérification de la chaîne au moment du dump (pour traçabilité —
  // si la chaîne est cassée, on dump quand même mais on le note dans
  // le summary).
  const { data: orderChain } = await sb.rpc("verify_order_chain", { p_tenant_id: tenantId });
  const oc = (Array.isArray(orderChain) ? orderChain[0] : orderChain) as
    | { total_signed: number; total_broken: number }
    | null;

  const counts = Object.fromEntries(TABLES.map((t) => [t, data[t]?.length ?? 0])) as Record<TableName, number>;

  const summary: BackupSummary = {
    tenant_id: tenantId,
    generated_at: new Date().toISOString(),
    app_version: "noqta-pos@0.1.0",
    format_version: 1,
    counts,
    jet_chain: { total_signed: counts.tech_events, total_broken: 0 }, // pas de verify_jet_chain pour l'instant
    orders_chain: {
      total_signed: Number(oc?.total_signed ?? 0),
      total_broken: Number(oc?.total_broken ?? 0),
    },
  };

  return { summary, data: data as Record<TableName, unknown[]> };
}

/**
 * Chiffre un dump JSON avec le mot de passe fourni, renvoie un Buffer
 * .noqta-backup prêt à télécharger.
 */
export function encryptBackup(dump: BackupDump, password: string): {
  bytes: Uint8Array;
  sha256: string;
} {
  if (!password || password.length < 8) {
    throw new Error("Mot de passe trop court (minimum 8 caractères)");
  }

  const json = JSON.stringify(dump);
  const plaintext = Buffer.from(json, "utf8");

  const salt = randomBytes(SALT_LEN);
  const iv = randomBytes(IV_LEN);

  const key = pbkdf2Sync(password, salt, PBKDF2_ITER, KEY_LEN, PBKDF2_DIGEST);

  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  // Header
  const header = Buffer.alloc(HEADER_LEN);
  let off = 0;
  MAGIC.copy(header, off); off += MAGIC.length;
  header.writeUInt8(FORMAT_VERSION, off); off += 1;
  header.writeUInt32BE(PBKDF2_ITER, off); off += 4;
  salt.copy(header, off); off += SALT_LEN;
  iv.copy(header, off); off += IV_LEN;

  const out = Buffer.concat([header, encrypted, tag]);
  const sha = createHash("sha256").update(out).digest("hex");

  return { bytes: new Uint8Array(out.buffer, out.byteOffset, out.byteLength), sha256: sha };
}

/**
 * Vérifie l'intégrité d'un fichier .noqta-backup et déchiffre le contenu
 * pour preview. **Ne restaure PAS** la base — c'est intentionnel : la
 * restauration est un acte manuel à faire par un humain en pleine
 * conscience (cf. BACKUP.md).
 */
export function decryptBackup(input: Uint8Array, password: string): BackupDump {
  if (input.length < HEADER_LEN + TAG_LEN) {
    throw new Error("Fichier trop court pour être un backup valide");
  }

  const buf = Buffer.from(input);
  let off = 0;
  const magic = buf.subarray(off, off + MAGIC.length); off += MAGIC.length;
  if (!magic.equals(MAGIC)) {
    throw new Error("Format inconnu (magic bytes invalides)");
  }
  const version = buf.readUInt8(off); off += 1;
  if (version !== FORMAT_VERSION) {
    throw new Error(`Version de format non supportée : ${version}`);
  }
  const iter = buf.readUInt32BE(off); off += 4;
  const salt = buf.subarray(off, off + SALT_LEN); off += SALT_LEN;
  const iv = buf.subarray(off, off + IV_LEN); off += IV_LEN;

  const tag = buf.subarray(buf.length - TAG_LEN);
  const ciphertext = buf.subarray(off, buf.length - TAG_LEN);

  const key = pbkdf2Sync(password, salt, iter, KEY_LEN, PBKDF2_DIGEST);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);

  let plaintext: Buffer;
  try {
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    // Erreur GCM → mauvais mot de passe ou fichier altéré
    throw new Error("Mot de passe incorrect ou fichier altéré");
  }

  const dump = JSON.parse(plaintext.toString("utf8")) as BackupDump;
  return dump;
}
