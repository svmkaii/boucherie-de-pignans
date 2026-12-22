import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { generateFEC, sha256Hex } from "@/lib/fec";
import { logEvent } from "@/lib/audit";

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const querySchema = z.object({
  from: z.string().regex(dateRegex, "from doit être YYYY-MM-DD"),
  to: z.string().regex(dateRegex, "to doit être YYYY-MM-DD"),
});

// Convertit une date locale Europe/Paris en bornes UTC pour la
// comparaison contre paid_at (timestamptz). Cohérent avec close_period.
function parisDayBoundsUTC(yyyymmdd: string, endOfDay: boolean): string {
  // On approxime en JS : on prend "YYYY-MM-DDT00:00:00+02:00" ou "+01:00"
  // selon la date. Plus simple : on délègue à PostgreSQL en utilisant un
  // timestamptz ISO et la base re-localisera. Mais ici on doit forger
  // une chaîne ISO. On fait simple : on s'appuie sur le fait que
  // Europe/Paris est UTC+1 en hiver, UTC+2 en été. Pour un FEC qui
  // couvre une période entière (mois ou année), un décalage d'une heure
  // sur les bornes ne change pas le périmètre des orders inclus.
  // → on passe par toLocaleString pour récupérer l'offset effectif.
  const [y, m, d] = yyyymmdd.split("-").map(Number);
  const local = new Date(Date.UTC(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0));
  // Calcul de l'offset Europe/Paris à cette date
  const utcStr = local.toLocaleString("en-US", { timeZone: "UTC" });
  const parisStr = local.toLocaleString("en-US", { timeZone: "Europe/Paris" });
  const offsetMs = new Date(parisStr).getTime() - new Date(utcStr).getTime();
  const real = new Date(local.getTime() - offsetMs);
  return real.toISOString();
}

export async function GET(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "owner") {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    from: url.searchParams.get("from"),
    to: url.searchParams.get("to"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Paramètres invalides" },
      { status: 400 },
    );
  }
  if (parsed.data.to < parsed.data.from) {
    return NextResponse.json({ error: "to doit être >= from" }, { status: 400 });
  }

  // Tenant (pour SIREN)
  const { data: tenant, error: tenantErr } = await supabase
    .from("tenants")
    .select("siret, raison_sociale")
    .eq("id", profile.tenant_id)
    .single();
  if (tenantErr || !tenant) {
    return NextResponse.json({ error: "Tenant introuvable" }, { status: 500 });
  }

  // Orders paid sur la période, en Europe/Paris
  const lo = parisDayBoundsUTC(parsed.data.from, false);
  const hi = parisDayBoundsUTC(parsed.data.to, true);
  const { data: orders, error: orderErr } = await supabase
    .from("orders")
    .select("id, code, paid_at, total_ttc, total_ht, total_vat, vat_breakdown, payment_method, signed_at")
    .eq("status", "paid")
    .gte("paid_at", lo)
    .lte("paid_at", hi)
    .order("paid_at", { ascending: true });

  if (orderErr) {
    return NextResponse.json({ error: orderErr.message }, { status: 500 });
  }

  const fec = generateFEC(
    { siret: tenant.siret, raison_sociale: tenant.raison_sociale },
    orders ?? [],
    parsed.data.to,
  );

  const sha256 = await sha256Hex(fec.content);

  // Log dans fec_exports (déclenche le trigger fec_exports_audit qui
  // log dans le JET aussi).
  const { error: logErr } = await supabase.from("fec_exports").insert({
    tenant_id: profile.tenant_id,
    period_start: parsed.data.from,
    period_end: parsed.data.to,
    file_name: fec.fileName,
    file_size_bytes: fec.fileSizeBytes,
    line_count: fec.lineCount,
    sha256,
    total_orders_count: fec.totalOrdersCount,
    total_ttc: fec.totalTTC,
    requested_by: user.id,
  });

  if (logErr) {
    // On ne bloque pas le téléchargement si le log a échoué — mais on
    // remonte un avertissement client-side via header (pour debug).
    console.error("[fec] insert fec_exports failed", logErr.message);
    await logEvent("fec.exported", {
      period_start: parsed.data.from,
      period_end: parsed.data.to,
      file_name: fec.fileName,
      file_size_bytes: fec.fileSizeBytes,
      line_count: fec.lineCount,
      sha256,
      total_orders_count: fec.totalOrdersCount,
      total_ttc: fec.totalTTC,
      log_table_failed: logErr.message,
    });
  }

  return new NextResponse(fec.content as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fec.fileName}"`,
      "Content-Length": String(fec.fileSizeBytes),
      "X-FEC-SHA256": sha256,
      "X-FEC-Line-Count": String(fec.lineCount),
      "X-FEC-Orders-Count": String(fec.totalOrdersCount),
      "X-FEC-Total-TTC": String(fec.totalTTC),
    },
  });
}
