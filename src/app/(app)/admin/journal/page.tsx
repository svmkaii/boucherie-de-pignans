import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ChevronLeft, Activity, ShieldCheck, ShieldAlert } from "lucide-react";

type TechEvent = {
  id: string;
  occurred_at: string;
  actor_user_id: string | null;
  actor_role: string | null;
  kind: string;
  payload: Record<string, unknown>;
  sequence_no: number;
  row_hash: string;
};

const KIND_LABELS: Record<string, string> = {
  "order.created": "Ticket créé",
  "order.status_change": "Changement de statut",
  "profiles.insert": "Nouvel utilisateur",
  "profiles.update": "Utilisateur modifié",
  "profiles.delete": "Utilisateur supprimé",
  "products.update": "Produit modifié",
  "tenants.update": "Entreprise modifiée",
  "chain.verified": "Vérification chaîne OK",
  "chain.broken": "Cassure de chaîne détectée",
  "auth.login": "Connexion",
  "auth.logout": "Déconnexion",
  "fec.exported": "Export FEC",
  "ticket.pdf_archived": "Ticket PDF archivé",
  "closure.requested": "Clôture demandée",
  "closure.created": "Clôture signée",
  "closure.refused_broken_chain": "Clôture refusée (chaîne cassée)",
  "backup.requested": "Sauvegarde chiffrée générée",
  "backup.verified": "Sauvegarde vérifiée",
};

export default async function AdminJournalPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "owner") redirect("/");

  const { data: events } = await supabase
    .from("tech_events")
    .select("id, occurred_at, actor_user_id, actor_role, kind, payload, sequence_no, row_hash")
    .order("sequence_no", { ascending: false })
    .limit(200);

  const list = (events || []) as TechEvent[];
  const actorIds = Array.from(new Set(list.map(e => e.actor_user_id).filter(Boolean) as string[]));
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", actorIds)
    : { data: [] };
  const actorNames = new Map<string, string>((actors || []).map(a => [a.id, a.full_name]));

  return (
    <div className="animate-fade-up md:max-w-4xl">
      <header className="mb-7 md:mb-10 flex items-center gap-3">
        <Link
          href="/admin/users"
          className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center"
          style={{ background: "rgba(28,22,18,0.06)" }}
        >
          <ChevronLeft className="w-4 h-4" />
        </Link>
        <div>
          <div className="eyebrow mb-2">Append-only</div>
          <h1 className="text-3xl md:text-5xl font-display leading-none" style={{ letterSpacing: "-0.025em" }}>
            Journal
          </h1>
          <p className="mt-3 text-sm md:text-base" style={{ color: "var(--color-stone)" }}>
            200 derniers événements signés.
          </p>
        </div>
      </header>

      {list.length === 0 && (
        <div className="text-center py-12 text-sm" style={{ color: "var(--color-stone-warm)" }}>
          Aucun événement journalisé
        </div>
      )}

      <div className="space-y-2">
        {list.map((e) => (
          <EventRow key={e.id} event={e} actorName={e.actor_user_id ? actorNames.get(e.actor_user_id) : undefined} />
        ))}
      </div>
    </div>
  );
}

function EventRow({ event, actorName }: { event: TechEvent; actorName: string | undefined }) {
  const label = KIND_LABELS[event.kind] ?? event.kind;
  const isBroken = event.kind === "chain.broken";
  const isVerified = event.kind === "chain.verified";
  const accent = isBroken ? "var(--color-oxblood)" : isVerified ? "var(--color-olive)" : "var(--color-stone-warm)";
  const Icon = isBroken ? ShieldAlert : isVerified ? ShieldCheck : Activity;
  const summary = summarize(event);

  return (
    <div
      className="rounded-2xl p-3 flex items-start gap-3"
      style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
    >
      <div
        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: "rgba(28,22,18,0.06)", color: accent }}
      >
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium font-display">{label}</span>
          <span
            className="text-[10px] px-1.5 py-0.5 rounded font-mono"
            style={{ background: "rgba(28,22,18,0.05)", color: "var(--color-stone-warm)" }}
          >
            #{event.sequence_no}
          </span>
        </div>
        <div className="text-[11px] mt-0.5" style={{ color: "var(--color-stone-warm)" }}>
          {new Date(event.occurred_at).toLocaleString("fr-FR", {
            day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit",
          })}
          {actorName && <> · {actorName}</>}
          {event.actor_role && <> · {event.actor_role}</>}
        </div>
        {summary && (
          <div className="text-xs mt-1.5" style={{ color: "var(--color-ink)" }}>
            {summary}
          </div>
        )}
        <div
          className="text-[9px] mt-1.5 font-mono truncate opacity-50"
          title={event.row_hash}
          style={{ color: "var(--color-stone-warm)" }}
        >
          {event.row_hash.slice(0, 16)}…
        </div>
      </div>
    </div>
  );
}

function summarize(e: TechEvent): string | null {
  const p = e.payload || {};
  if (e.kind === "order.created") return `${(p as any).code} · ${formatEUR((p as any).total_ttc)}`;
  if (e.kind === "order.status_change") return `${(p as any).code} : ${(p as any).from} → ${(p as any).to}`;
  if (e.kind === "chain.verified") return `${(p as any).total_signed} ticket(s) vérifié(s)`;
  if (e.kind === "chain.broken")
    return `cassure au ticket ${(p as any).first_broken_order_code} (#${(p as any).first_broken_sequence_no})`;
  if (e.kind === "closure.created") {
    const k = (p as any).kind;
    const total = formatEUR((p as any).total_ttc);
    return `${k} · ${(p as any).period_start} → ${(p as any).period_end} · ${total} · #${(p as any).sequence_no}`;
  }
  if (e.kind === "closure.requested")
    return `${(p as any).kind} · ${(p as any).period_start} → ${(p as any).period_end}`;
  if (e.kind === "closure.refused_broken_chain")
    return `${(p as any).kind} · ${(p as any).total_broken} ticket(s) cassé(s)`;
  if (e.kind === "fec.exported") {
    const total = formatEUR((p as any).total_ttc);
    return `${(p as any).file_name} · ${(p as any).total_orders_count} ticket(s) · ${total}`;
  }
  if (e.kind === "ticket.pdf_archived") {
    const sz = Number((p as any).file_size_bytes ?? 0);
    return `${(p as any).order_code} · ${Math.round(sz / 1024)} KB`;
  }
  if (e.kind === "backup.requested") {
    const sz = Number((p as any).file_size_bytes ?? 0);
    const counts = ((p as any).content_summary?.counts ?? {}) as Record<string, number>;
    const orders = counts.orders ?? 0;
    return `${(p as any).file_name} · ${Math.round(sz / 1024)} KB · ${orders} ticket(s)`;
  }
  if (e.kind === "products.update") {
    const old = ((p as any).old || {}) as Record<string, unknown>;
    const ne = ((p as any).new || {}) as Record<string, unknown>;
    const changes: string[] = [];
    if (old.price_ttc !== ne.price_ttc) changes.push(`prix ${old.price_ttc}→${ne.price_ttc}`);
    if (old.vat_rate !== ne.vat_rate) changes.push(`TVA ${old.vat_rate}→${ne.vat_rate}`);
    if (old.is_active !== ne.is_active) changes.push(`actif ${old.is_active}→${ne.is_active}`);
    return `${ne.name ?? old.name}${changes.length ? " · " + changes.join(", ") : ""}`;
  }
  return null;
}

function formatEUR(n: unknown): string {
  const v = Number(n);
  if (Number.isNaN(v)) return "—";
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(v);
}
