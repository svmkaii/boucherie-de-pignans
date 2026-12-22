import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";

export type HealthIssue = {
  id: string;
  label: string;
  detail: string;
  migration?: string;
};

type Check = {
  id: string;
  label: string;
  detail: string;
  migration?: string;
  run: (sb: ReturnType<typeof createAdminClient>) => Promise<boolean>;
};

const CHECKS: Check[] = [
  {
    id: "0002_can_manage_products",
    label: "Permission « gérer les produits » non installée",
    detail:
      "La colonne profiles.can_manage_products est absente. Conséquence : la génération des codes-barres et la modification du catalogue échouent avec « Compte désactivé ».",
    migration: "supabase/migrations/0002_cashier_product_perm.sql",
    async run(sb) {
      const { error } = await sb.from("profiles").select("can_manage_products").limit(1);
      return !(error?.code === "42703");
    },
  },
  {
    id: "0004_tenants_table",
    label: "Multi-tenant non installé (table tenants absente)",
    detail:
      "La table tenants n'existe pas. Conséquence : la page « Mon entreprise » affiche une erreur et les futures fonctions (FEC, mentions légales, clôtures) ne pourront pas tourner.",
    migration: "supabase/migrations/0004_tenants.sql",
    async run(sb) {
      const { error } = await sb.from("tenants").select("id").limit(1);
      return !(error?.code === "42P01");
    },
  },
  {
    id: "0004_tenant_id_on_profiles",
    label: "Colonne profiles.tenant_id manquante",
    detail:
      "La migration 0004 (multi-tenant) n'a pas été appliquée jusqu'au bout : profiles.tenant_id est absent et le RLS rejettera toutes les requêtes.",
    migration: "supabase/migrations/0004_tenants.sql",
    async run(sb) {
      const { error } = await sb.from("profiles").select("tenant_id").limit(1);
      return !(error?.code === "42703");
    },
  },
  {
    id: "0004_tenant_id_on_orders",
    label: "Colonne orders.tenant_id manquante",
    detail:
      "La migration 0004 (multi-tenant) n'a pas été appliquée sur la table orders. Les ventes ne peuvent pas être rattachées à un tenant.",
    migration: "supabase/migrations/0004_tenants.sql",
    async run(sb) {
      const { error } = await sb.from("orders").select("tenant_id").limit(1);
      return !(error?.code === "42703");
    },
  },
  {
    id: "0005_orders_chain_columns",
    label: "Chaînage cryptographique non installé",
    detail:
      "Les colonnes orders.row_hash / sequence_no sont absentes : aucune signature NF525 sur les tickets. Le bouton « Vérifier la chaîne » échouera.",
    migration: "supabase/migrations/0005_chaining_jet.sql",
    async run(sb) {
      const { error } = await sb.from("orders").select("row_hash, sequence_no").limit(1);
      return !(error?.code === "42703");
    },
  },
  {
    id: "0005_tech_events_table",
    label: "Journal d'événements (JET) non installé",
    detail:
      "La table tech_events est absente. Aucune action sensible n'est tracée — incompatible avec NF525.",
    migration: "supabase/migrations/0005_chaining_jet.sql",
    async run(sb) {
      const { error } = await sb.from("tech_events").select("id").limit(1);
      return !(error?.code === "42P01");
    },
  },
  {
    id: "0008_closures_table",
    label: "Clôtures Z non installées",
    detail:
      "La table closures est absente. Impossible de produire les clôtures journalières/mensuelles/annuelles exigées par NF525.",
    migration: "supabase/migrations/0008_closures.sql",
    async run(sb) {
      const { error } = await sb.from("closures").select("id").limit(1);
      return !(error?.code === "42P01");
    },
  },
  {
    id: "0009_fec_exports_table",
    label: "Traçabilité des exports FEC non installée",
    detail:
      "La table fec_exports est absente. Les exports FEC ne seront pas tracés (hash SHA-256, période, demandeur).",
    migration: "supabase/migrations/0009_fec.sql",
    async run(sb) {
      const { error } = await sb.from("fec_exports").select("id").limit(1);
      return !(error?.code === "42P01");
    },
  },
  {
    id: "0010_pdf_archives_table",
    label: "Archivage PDF des tickets non installé",
    detail:
      "La table pdf_archives est absente. Les PDF générés ne seront pas conservés ni traçables (SHA-256).",
    migration: "supabase/migrations/0010_pdf_tickets.sql",
    async run(sb) {
      const { error } = await sb.from("pdf_archives").select("id").limit(1);
      return !(error?.code === "42P01");
    },
  },
  {
    id: "0011_backup_archives_table",
    label: "Traçabilité des sauvegardes non installée",
    detail:
      "La table backup_archives est absente. Les exports de sauvegarde ne seront pas tracés (SHA-256, compteurs).",
    migration: "supabase/migrations/0011_backups.sql",
    async run(sb) {
      const { error } = await sb.from("backup_archives").select("id").limit(1);
      return !(error?.code === "42P01");
    },
  },
  {
    id: "phase5_tenant_legal_info",
    label: "Mentions légales tenant incomplètes",
    detail:
      "Au moins un tenant actif n'a pas sa raison sociale, son SIRET, sa TVA intracommunautaire ou son APE renseigné. Les tickets et PDF auront des champs vides — incompatible avec NF525. À compléter dans Admin → Mon entreprise.",
    migration: "/admin/tenant",
    async run(sb) {
      const { data, error } = await sb
        .from("tenants")
        .select("raison_sociale, siret, tva_intra, ape_naf")
        .eq("is_active", true);
      if (error) return true; // si on ne peut pas lire, ne pas faire échouer le check (déjà couvert par 0004)
      return !(data ?? []).some(
        (t) => !t.raison_sociale || !t.siret || !t.tva_intra || !t.ape_naf,
      );
    },
  },

  // ============================================================
  // Phase 7 — checks de fraîcheur (runtime)
  // Contrairement aux checks de schéma ci-dessus (qui s'allument
  // au déploiement), ceux-ci s'allument en exploitation si le
  // gérant rate une obligation NF525.
  // ============================================================
  {
    id: "phase7_chain_integrity",
    label: "Chaîne des tickets cassée",
    detail:
      "Au moins un ticket signé a un row_hash qui ne correspond pas à son contenu. Une intervention directe en base a contourné les triggers d'inaltérabilité. Vérifier le Journal pour identifier la cassure.",
    migration: "/admin/users",
    async run(sb) {
      const { data: tenants } = await sb.from("tenants").select("id").eq("is_active", true);
      if (!tenants?.length) return true;
      for (const t of tenants) {
        const { data, error } = await sb.rpc("verify_order_chain", { p_tenant_id: t.id });
        if (error) return true; // RPC inexistant → couvert par checks schéma
        const r = Array.isArray(data) ? data[0] : data;
        if (Number(r?.total_broken ?? 0) > 0) return false;
      }
      return true;
    },
  },
  {
    id: "phase7_daily_closure_freshness",
    label: "Clôture journalière non faite",
    detail:
      "Des ventes ont été enregistrées mais la dernière clôture journalière (Z) date d'avant hier. NF525 exige une clôture au moins quotidienne. À régulariser dans Admin → Clôtures Z.",
    migration: "/admin/closures",
    async run(sb) {
      const { data: tenants } = await sb.from("tenants").select("id").eq("is_active", true);
      if (!tenants?.length) return true;

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const ystr =
        `${yesterday.getFullYear()}-` +
        `${String(yesterday.getMonth() + 1).padStart(2, "0")}-` +
        `${String(yesterday.getDate()).padStart(2, "0")}`;

      for (const t of tenants) {
        const { count: paidCount } = await sb
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", t.id)
          .eq("status", "paid");
        if (!paidCount) continue; // jamais vendu : on ne reproche rien

        const { data: lastDaily } = await sb
          .from("closures")
          .select("period_end")
          .eq("tenant_id", t.id)
          .eq("kind", "daily")
          .order("period_end", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!lastDaily?.period_end || lastDaily.period_end < ystr) return false;
      }
      return true;
    },
  },
  {
    id: "0013_realtime_publication",
    label: "Notifications temps réel non installées",
    detail:
      "Les tables orders et products ne sont pas dans la publication supabase_realtime. La cloche de notifications fonctionne en polling 60 s mais sans push instantané. À appliquer pour activer le temps réel.",
    migration: "supabase/migrations/0013_realtime_publication.sql",
    async run(sb) {
      // Lecture directe de la vue système pg_publication_tables.
      // Si le service role n'a pas accès (ce qui peut arriver selon
      // la config), on considère le check OK pour éviter un faux positif.
      const probe = await sb
        .from("pg_publication_tables" as never)
        .select("tablename")
        .eq("pubname", "supabase_realtime");
      if (probe.error) return true;
      const rows = (probe.data ?? []) as Array<{ tablename: string }>;
      const tables = new Set(rows.map((r) => r.tablename));
      return tables.has("orders") && tables.has("products");
    },
  },
  {
    id: "phase7_backup_freshness",
    label: "Sauvegarde absente ou trop ancienne",
    detail:
      "La dernière sauvegarde chiffrée date de plus de 30 jours (ou aucune n'a été faite). Sans backup récent, une perte de la base entraîne la perte des données comptables exigées NF525 sur 6 ans. À faire dans Admin → Sauvegarde.",
    migration: "/admin/backup",
    async run(sb) {
      const { data: tenants } = await sb.from("tenants").select("id").eq("is_active", true);
      if (!tenants?.length) return true;

      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);

      for (const t of tenants) {
        const { count: paidCount } = await sb
          .from("orders")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", t.id)
          .eq("status", "paid");
        if (!paidCount) continue; // pas encore de données → pas urgent

        const { data: lastBackup } = await sb
          .from("backup_archives")
          .select("requested_at")
          .eq("tenant_id", t.id)
          .order("requested_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!lastBackup?.requested_at || new Date(lastBackup.requested_at) < cutoff) return false;
      }
      return true;
    },
  },
];

// Cache process-wide (5 min). La santé du schéma ne change qu'avec une
// migration, donc inutile de re-sonder la DB à chaque navigation.
// On passe par le client admin (service role) pour ne pas dépendre des
// cookies de la requête — sinon unstable_cache rejette l'appel.
export const checkDbHealth = unstable_cache(
  async (): Promise<HealthIssue[]> => {
    const sb = createAdminClient();
    const results = await Promise.all(
      CHECKS.map(async (c) => {
        try {
          return { check: c, ok: await c.run(sb) };
        } catch {
          return { check: c, ok: true };
        }
      })
    );
    return results
      .filter((r) => !r.ok)
      .map(({ check }) => ({
        id: check.id,
        label: check.label,
        detail: check.detail,
        migration: check.migration,
      }));
  },
  ["db-health-checks"],
  { revalidate: 300, tags: ["db-health"] }
);
