// JET — Helper côté app pour ajouter des événements au journal.
// La plupart des événements sensibles sont auto-loggés via des
// triggers SQL (cf. log_sensitive_change / log_order_event dans
// 0005_chaining_jet.sql). Ce helper sert pour les événements qui
// n'ont pas de DML naturel : login, déclenchement de vérification
// de chaîne, clôture Z manuelle, export FEC, etc.

import { createClient } from "@/lib/supabase/server";

export type AuditKind =
  | "auth.login"
  | "auth.logout"
  | "chain.verified"
  | "chain.broken"
  | "fec.exported"
  | "closure.requested"
  | "backup.requested"
  | "backup.verified";

export async function logEvent(kind: AuditKind | string, payload: Record<string, unknown> = {}) {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("tech_events").insert({
      kind,
      payload: payload as never,
    });
    if (error) {
      console.error("[audit] insert failed", kind, error.message);
    }
  } catch (e) {
    console.error("[audit] threw", kind, e);
  }
}
