import { createClient, createAdminClient } from "@/lib/supabase/server";
import { checkDbHealth } from "@/lib/db-health";
import { LOW_STOCK_THRESHOLD } from "@/lib/stock";

export type NotifLevel = "critical" | "warning" | "info";
export type NotifIcon =
  | "alert"
  | "shield-alert"
  | "package-off"
  | "package-warn"
  | "barcode-off"
  | "clock"
  | "database"
  | "scroll"
  | "shield-check"
  | "building";

export interface AppNotification {
  id: string;
  level: NotifLevel;
  icon: NotifIcon;
  title: string;
  detail: string;
  href?: string;
  /** Sort key — ISO date or numeric priority for stable ordering */
  ts: string;
  /** Optional badge string ex. "12 produits", "3 tickets" */
  badge?: string;
}

const LEVEL_PRIORITY: Record<NotifLevel, number> = {
  critical: 0,
  warning: 1,
  info: 2,
};

/**
 * Agrège l'ensemble des notifications de l'application pour le gérant courant.
 *
 * Sources :
 * - DB health (schéma + checks runtime NF525 — délègue à checkDbHealth)
 * - Produits en rupture (stock = 0, actifs)
 * - Produits en stock bas (0 < stock <= LOW_STOCK_THRESHOLD, actifs)
 * - Produits sans code-barre (actifs)
 * - Tickets en attente de paiement depuis > 10 min
 *
 * Pas de cache : chaque appel re-sonde la base, ce qui permet au panneau
 * notifs d'être quasi temps-réel (rafraîchi par polling client).
 */
export async function getNotifications(): Promise<AppNotification[]> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "owner") return [];

  const out: AppNotification[] = [];

  // 1. DB health — schéma + checks runtime NF525
  try {
    const issues = await checkDbHealth();
    for (const i of issues) {
      // Distingue les checks runtime (préfixe phase7_) des checks schéma
      const isRuntime = i.id.startsWith("phase7_") || i.id === "phase5_tenant_legal_info";
      out.push({
        id: `dbhealth:${i.id}`,
        level: isRuntime ? "warning" : "critical",
        icon: i.id === "phase7_chain_integrity"
          ? "shield-alert"
          : i.id === "phase7_backup_freshness"
            ? "database"
            : i.id === "phase7_daily_closure_freshness"
              ? "scroll"
              : i.id === "phase5_tenant_legal_info"
                ? "building"
                : "alert",
        title: i.label,
        detail: i.detail,
        href: i.migration?.startsWith("/") ? i.migration : undefined,
        ts: "1900-01-01T00:00:00Z", // top of list — sort key for criticals
      });
    }
  } catch {
    // Si db-health plante, ne casse pas tout le panneau
  }

  const admin = createAdminClient();

  // 2. Tenant courant (pour scoper les notifs business)
  const { data: profile } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", user.id)
    .single();
  const tenantId = profile?.tenant_id as string | undefined;

  if (tenantId) {
    // 3. Produits en rupture (stock = 0)
    try {
      const { data: outOfStock } = await admin
        .from("products")
        .select("id, name, unit, stock")
        .eq("tenant_id", tenantId)
        .eq("is_active", true)
        .eq("stock", 0)
        .limit(20);

      if (outOfStock && outOfStock.length > 0) {
        out.push({
          id: "stock:out",
          level: "critical",
          icon: "package-off",
          title: outOfStock.length === 1
            ? "1 produit en rupture"
            : `${outOfStock.length} produits en rupture`,
          detail: outOfStock.slice(0, 5).map(p => p.name).join(", ") +
            (outOfStock.length > 5 ? ` +${outOfStock.length - 5} autres` : ""),
          href: "/catalog#stock-out",
          ts: "1900-01-02T00:00:00Z",
          badge: String(outOfStock.length),
        });
      }
    } catch { /* swallow */ }

    // 4. Produits en stock bas (0 < stock <= LOW_STOCK_THRESHOLD)
    try {
      const { data: lowStock } = await admin
        .from("products")
        .select("id, name, unit, stock")
        .eq("tenant_id", tenantId)
        .eq("is_active", true)
        .gt("stock", 0)
        .lte("stock", LOW_STOCK_THRESHOLD)
        .order("stock", { ascending: true })
        .limit(20);

      if (lowStock && lowStock.length > 0) {
        out.push({
          id: "stock:low",
          level: "warning",
          icon: "package-warn",
          title: lowStock.length === 1
            ? "1 produit à réapprovisionner"
            : `${lowStock.length} produits à réapprovisionner`,
          detail: lowStock.slice(0, 5)
            .map(p => `${p.name} (${p.stock}${p.unit === "kg" ? " kg" : p.unit === "g" ? " g" : ""})`)
            .join(", ") + (lowStock.length > 5 ? ` +${lowStock.length - 5} autres` : ""),
          href: "/catalog#stock-low",
          ts: "1900-01-03T00:00:00Z",
          badge: String(lowStock.length),
        });
      }
    } catch { /* swallow */ }

    // 5. Produits sans code-barre
    try {
      const { count: noBarcodeCount } = await admin
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("is_active", true)
        .is("barcode", null);

      if (noBarcodeCount && noBarcodeCount > 0) {
        out.push({
          id: "barcode:missing",
          level: "info",
          icon: "barcode-off",
          title: noBarcodeCount === 1
            ? "1 produit sans code-barre"
            : `${noBarcodeCount} produits sans code-barre`,
          detail: "Génère un code-barre pour pouvoir scanner ces produits en caisse.",
          href: "/catalog#missing-barcodes",
          ts: "1900-01-04T00:00:00Z",
          badge: String(noBarcodeCount),
        });
      }
    } catch { /* swallow */ }

    // 6. Tickets en attente de paiement depuis > 10 min
    try {
      const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { data: pending } = await admin
        .from("orders")
        .select("id, code, total_ttc, created_at")
        .eq("tenant_id", tenantId)
        .eq("status", "awaiting_payment")
        .lt("created_at", cutoff)
        .order("created_at", { ascending: true })
        .limit(20);

      if (pending && pending.length > 0) {
        out.push({
          id: "orders:pending",
          level: "warning",
          icon: "clock",
          title: pending.length === 1
            ? "1 ticket en attente de paiement"
            : `${pending.length} tickets en attente de paiement`,
          detail: pending.slice(0, 5).map(o => o.code).join(", ") +
            (pending.length > 5 ? ` +${pending.length - 5} autres` : ""),
          href: "/orders?q=",
          ts: pending[0].created_at,
          badge: String(pending.length),
        });
      }
    } catch { /* swallow */ }
  }

  // Tri : par level (critical > warning > info) puis par ts décroissant
  out.sort((a, b) => {
    const dl = LEVEL_PRIORITY[a.level] - LEVEL_PRIORITY[b.level];
    if (dl !== 0) return dl;
    return a.ts.localeCompare(b.ts);
  });

  return out;
}
