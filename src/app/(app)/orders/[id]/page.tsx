import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  ChevronLeft, Check, FileText, Mail, AlertCircle, ShieldCheck, User, CreditCard, Banknote,
  Hash, CalendarDays, Clock, ScanLine, XCircle,
} from "lucide-react";
import { formatEUR } from "@/lib/vat";
import { TicketBarcode } from "@/components/ticket-barcode";

type OrderItem = {
  id: string;
  product_name_snapshot: string;
  qty: number | string;
  unit: string;
  unit_price_ttc: number | string;
  vat_rate: number | string;
  line_total_ttc: number | string;
};

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string }>;
}) {
  const { id } = await params;
  const { paid } = await searchParams;
  const supabase = await createClient();

  const { data: order } = await supabase
    .from("orders")
    .select(`*, order_items(*), profiles!orders_cashier_id_fkey(full_name)`)
    .eq("id", id)
    .single();

  if (!order) notFound();

  const { data: tenant } = await supabase
    .from("tenants")
    .select("raison_sociale, forme_juridique, adresse_ligne1, adresse_ligne2, code_postal, ville, pays, siret, tva_intra, ape_naf, telephone")
    .eq("id", order.tenant_id)
    .single();

  const dateRef = new Date(order.paid_at ?? order.created_at);
  const dateFmt = dateRef.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const timeFmt = dateRef.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const shortTimeFmt = dateRef.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  const totalTTC = Number(order.total_ttc);
  const adresseSecondaire = [tenant?.code_postal, tenant?.ville].filter(Boolean).join(" ");
  const items = (order.order_items as OrderItem[]) || [];
  const itemsCount = items.length;

  const isPaid = order.status === "paid";
  const isCancelled = order.status === "cancelled";
  const isCash = order.payment_method === "cash";
  const paymentLabel = isCash ? "Espèces" : order.payment_method === "sumup" ? "SumUp" : order.payment_method ?? "—";

  // Charger le profil de l'utilisateur qui a annulé (séparé pour ne pas alourdir
  // le SELECT principal — la majorité des tickets ne sont pas annulés).
  let cancelledByName: string | null = null;
  if (isCancelled && order.cancelled_by) {
    const { data: cancelledByProfile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", order.cancelled_by)
      .maybeSingle();
    cancelledByName = cancelledByProfile?.full_name ?? null;
  }
  const cancelledAtFmt = order.cancelled_at
    ? new Date(order.cancelled_at).toLocaleString("fr-FR", {
        day: "2-digit", month: "long", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      })
    : null;

  return (
    <div className="animate-fade-up pb-8">
      {paid && (
        <div className="rounded-xl p-3 flex items-center gap-2 mb-4 animate-fade-up md:max-w-3xl" style={{ background: "rgba(85,107,47,0.1)", color: "var(--color-olive)" }}>
          <Check className="w-4 h-4" />
          <span className="text-sm font-medium">Paiement validé · ticket archivé</span>
        </div>
      )}

      {isCancelled && (
        <div
          role="alert"
          className="rounded-xl p-4 flex items-start gap-3 mb-4 animate-fade-up md:max-w-3xl"
          style={{
            background: "linear-gradient(135deg, rgba(150,43,48,0.08) 0%, rgba(150,43,48,0.04) 100%)",
            color: "var(--color-oxblood)",
            boxShadow: "inset 0 0 0 1px rgba(150,43,48,0.18)",
          }}
        >
          <XCircle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={2.2} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold font-display">Ticket annulé</div>
            <div className="text-[12px] mt-0.5 leading-relaxed" style={{ color: "var(--color-stone)" }}>
              {cancelledAtFmt && <>Annulé le <span className="font-medium" style={{ color: "var(--color-ink)" }}>{cancelledAtFmt}</span></>}
              {cancelledByName && <> · par <span className="font-medium" style={{ color: "var(--color-ink)" }}>{cancelledByName}</span></>}
              {!cancelledAtFmt && !cancelledByName && (
                <>Cette commande n&apos;a pas été encaissée et a été annulée.</>
              )}
            </div>
            {order.cancellation_reason && (
              <div className="text-[12px] mt-1.5 italic" style={{ color: "var(--color-stone)" }}>
                « {order.cancellation_reason} »
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center gap-3 mb-5 md:mb-8">
        <Link
          href="/orders"
          className="w-9 h-9 md:w-10 md:h-10 rounded-xl flex items-center justify-center transition-colors"
          style={{ background: "rgba(28,22,18,0.06)" }}
        >
          <ChevronLeft className="w-4 h-4" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl md:text-3xl font-medium font-display truncate">{order.code}</h1>
          <p className="text-xs md:text-sm" style={{ color: "var(--color-stone-warm)" }}>
            {dateFmt} · {timeFmt}
          </p>
        </div>
        <div className="ml-auto hidden md:flex items-center gap-2">
          <a
            href={`/api/tickets/${order.id}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="h-10 px-4 rounded-xl text-sm font-medium flex items-center gap-2 transition-all active:scale-[0.97]"
            style={{ background: "white", color: "var(--color-ink)", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
          >
            <FileText className="w-4 h-4" /> PDF
          </a>
          <button
            className="h-10 px-4 rounded-xl text-sm font-medium flex items-center gap-2 transition-all active:scale-[0.97]"
            style={{ background: "var(--color-ink)", color: "var(--color-bone-2)" }}
          >
            <Mail className="w-4 h-4" /> Envoyer
          </button>
        </div>
      </div>

      <div className="md:grid md:grid-cols-[minmax(0,420px)_minmax(0,1fr)] md:gap-10 md:items-start">
        {/* === Ticket physique === */}
        <ReceiptCard
          tenant={tenant}
          order={order}
          items={items}
          dateFmt={dateFmt}
          timeFmt={timeFmt}
          adresseSecondaire={adresseSecondaire}
          totalTTC={totalTTC}
          isCancelled={isCancelled}
        />

        {/* === Colonne droite : métadonnées (desktop) / actions (mobile) === */}
        <div className="mt-6 md:mt-0 space-y-4">
          {/* Statut + paiement */}
          <Card>
            <SectionTitle>Statut</SectionTitle>
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  background: isPaid
                    ? "rgba(85,107,47,0.12)"
                    : isCancelled
                      ? "rgba(150,43,48,0.12)"
                      : "rgba(184,115,51,0.12)",
                  color: isPaid
                    ? "var(--color-olive)"
                    : isCancelled
                      ? "var(--color-oxblood)"
                      : "var(--color-copper)",
                }}
              >
                {isPaid
                  ? <Check className="w-5 h-5" strokeWidth={2.4} />
                  : isCancelled
                    ? <XCircle className="w-5 h-5" strokeWidth={2.2} />
                    : <AlertCircle className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold font-display">
                  {isPaid ? "Encaissé" : statusLabel(order.status)}
                </div>
                <div className="text-[11px]" style={{ color: "var(--color-stone-warm)" }}>
                  {isPaid
                    ? `Paiement validé via ${paymentLabel.toLowerCase()}`
                    : isCancelled
                      ? cancelledByName
                        ? `Annulé par ${cancelledByName}`
                        : "Ticket annulé"
                      : "En attente de paiement"}
                </div>
              </div>
            </div>
          </Card>

          {/* Récap rapide */}
          <Card>
            <SectionTitle>Récapitulatif</SectionTitle>
            <div className="space-y-2.5 text-sm">
              <Row icon={Hash} label="Ticket" value={order.code} mono />
              <Row icon={CalendarDays} label="Date" value={dateRef.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" })} />
              <Row icon={Clock} label="Heure" value={shortTimeFmt} />
              <Row
                icon={isCash ? Banknote : CreditCard}
                label="Paiement"
                value={paymentLabel}
              />
              <Row
                icon={User}
                label="Caissier"
                value={order.profiles?.full_name || "—"}
              />
              <div className="pt-2 mt-2 border-t flex items-baseline justify-between" style={{ borderColor: "rgba(28,22,18,0.06)" }}>
                <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--color-stone-warm)" }}>
                  Total TTC
                </span>
                <span className="text-2xl md:text-3xl font-medium font-display">{formatEUR(totalTTC)}</span>
              </div>
              <div className="text-[11px]" style={{ color: "var(--color-stone-warm)" }}>
                {itemsCount} article{itemsCount > 1 ? "s" : ""} · HT {formatEUR(Number(order.total_ht))}
              </div>
            </div>
          </Card>

          {/* Signature NF525 */}
          {order.sequence_no != null && (
            <Card>
              <div className="flex items-center gap-2 mb-3">
                <ShieldCheck className="w-4 h-4" style={{ color: "var(--color-olive)" }} />
                <SectionTitle inline>Signature NF525</SectionTitle>
              </div>
              <div className="space-y-2 text-xs">
                <KeyValue label="Numéro séquentiel" value={`#${order.sequence_no}`} mono />
                {order.signed_at && (
                  <KeyValue
                    label="Signé le"
                    value={new Date(order.signed_at).toLocaleString("fr-FR", {
                      day: "2-digit", month: "2-digit", year: "numeric",
                      hour: "2-digit", minute: "2-digit", second: "2-digit",
                    })}
                  />
                )}
                {order.row_hash && (
                  <div>
                    <div className="text-[10px] font-semibold uppercase mb-1" style={{ color: "var(--color-stone-warm)", letterSpacing: "0.1em" }}>
                      Empreinte SHA-256
                    </div>
                    <div
                      className="text-[10.5px] font-mono break-all rounded-lg p-2.5"
                      style={{
                        background: "rgba(28,22,18,0.04)",
                        color: "var(--color-ink)",
                        lineHeight: 1.5,
                      }}
                      title={order.row_hash}
                    >
                      {order.row_hash}
                    </div>
                  </div>
                )}
                {order.sumup_tx_code && (
                  <KeyValue label="Réf. SumUp" value={order.sumup_tx_code} mono />
                )}
              </div>
            </Card>
          )}

          {/* Actions — mobile uniquement (en desktop c'est dans le header) */}
          <div className="grid grid-cols-2 gap-2 md:hidden">
            <a
              href={`/api/tickets/${order.id}/pdf`}
              target="_blank"
              rel="noreferrer"
              className="py-3 rounded-xl text-sm font-medium flex items-center justify-center gap-2"
              style={{ background: "white", color: "var(--color-ink)", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
            >
              <FileText className="w-4 h-4" /> PDF
            </a>
            <button
              className="py-3 rounded-xl text-sm font-medium flex items-center justify-center gap-2"
              style={{ background: "white", color: "var(--color-ink)", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
            >
              <Mail className="w-4 h-4" /> Envoyer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   Sous-composants
   ========================================================================== */

function ReceiptCard({
  tenant, order, items, dateFmt, timeFmt, adresseSecondaire, totalTTC, isCancelled = false,
}: {
  tenant: any;
  order: any;
  items: OrderItem[];
  dateFmt: string;
  timeFmt: string;
  adresseSecondaire: string;
  totalTTC: number;
  isCancelled?: boolean;
}) {
  return (
    <div className="md:sticky md:top-8">
      <div
        className="relative rounded-2xl md:rounded-none p-5 md:p-8 md:pt-10"
        style={{
          background: "white",
          boxShadow: "0 1px 3px rgba(28,22,18,0.04)",
          // Coins en zigzag haut/bas pour évoquer le ticket de caisse réel (desktop)
          // -- on applique via mask-image inline pour le SVG rendu côté CSS
        }}
      >
        {/* Watermark "ANNULÉ" — overlay diagonal en filigrane sur tout le ticket
            pour rendre le statut immédiatement lisible, même en miniature ou en
            impression. pointer-events:none pour ne pas gêner la lecture. */}
        {isCancelled && (
          <div
            className="absolute inset-0 flex items-center justify-center overflow-hidden pointer-events-none rounded-2xl md:rounded-none"
            aria-hidden="true"
          >
            <div
              className="font-display select-none whitespace-nowrap"
              style={{
                color: "var(--color-oxblood)",
                opacity: 0.13,
                fontSize: "clamp(72px, 18vw, 160px)",
                letterSpacing: "0.04em",
                fontWeight: 700,
                transform: "rotate(-22deg)",
                textShadow: "0 0 1px rgba(150,43,48,0.4)",
              }}
            >
              ANNULÉ
            </div>
          </div>
        )}
        {/* Bandeau d'en-tête "TICKET ANNULÉ" — visible et accessible (rôle status) */}
        {isCancelled && (
          <div
            role="status"
            className="relative -mx-5 md:-mx-8 -mt-5 md:-mt-10 mb-4 px-5 md:px-8 py-2.5 flex items-center justify-center gap-2 rounded-t-2xl md:rounded-none"
            style={{
              background: "var(--color-oxblood)",
              color: "white",
              letterSpacing: "0.18em",
            }}
          >
            <XCircle className="w-3.5 h-3.5" strokeWidth={2.4} aria-hidden="true" />
            <span className="text-[11px] font-bold uppercase">Ticket annulé · Aucune vente enregistrée</span>
          </div>
        )}
        {/* Bordure dentelée haut/bas façon ticket de caisse — desktop uniquement */}
        <div
          className="hidden md:block absolute -top-2 left-0 right-0 h-3"
          style={{
            background: "white",
            WebkitMaskImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 12' preserveAspectRatio='none'><polygon points='0,12 10,0 20,12' fill='black'/></svg>\")",
            WebkitMaskSize: "12px 12px",
            WebkitMaskRepeat: "repeat-x",
            maskImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 12' preserveAspectRatio='none'><polygon points='0,12 10,0 20,12' fill='black'/></svg>\")",
            maskSize: "12px 12px",
            maskRepeat: "repeat-x",
            filter: "drop-shadow(0 -1px 0 rgba(28,22,18,0.04))",
          }}
        />
        <div
          className="hidden md:block absolute -bottom-2 left-0 right-0 h-3"
          style={{
            background: "white",
            WebkitMaskImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 12' preserveAspectRatio='none'><polygon points='0,0 10,12 20,0' fill='black'/></svg>\")",
            WebkitMaskSize: "12px 12px",
            WebkitMaskRepeat: "repeat-x",
            maskImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 12' preserveAspectRatio='none'><polygon points='0,0 10,12 20,0' fill='black'/></svg>\")",
            maskSize: "12px 12px",
            maskRepeat: "repeat-x",
            filter: "drop-shadow(0 1px 0 rgba(28,22,18,0.04))",
          }}
        />

        {/* En-tête boutique */}
        <div className="text-center pb-4 border-b border-dashed" style={{ borderColor: "rgba(28,22,18,0.15)" }}>
          <div className="text-base md:text-lg font-medium font-display">{tenant?.raison_sociale ?? "—"}</div>
          {tenant?.forme_juridique && (
            <div className="text-[10px] md:text-[11px] mt-0.5" style={{ color: "var(--color-stone-warm)" }}>{tenant.forme_juridique}</div>
          )}
          {tenant?.adresse_ligne1 && (
            <div className="text-[10px] md:text-[11px] mt-1" style={{ color: "var(--color-stone-warm)" }}>{tenant.adresse_ligne1}</div>
          )}
          {tenant?.adresse_ligne2 && (
            <div className="text-[10px] md:text-[11px]" style={{ color: "var(--color-stone-warm)" }}>{tenant.adresse_ligne2}</div>
          )}
          {adresseSecondaire && (
            <div className="text-[10px] md:text-[11px]" style={{ color: "var(--color-stone-warm)" }}>{adresseSecondaire}</div>
          )}
          {tenant?.telephone && (
            <div className="text-[10px] md:text-[11px] mt-0.5" style={{ color: "var(--color-stone-warm)" }}>{tenant.telephone}</div>
          )}
          <div className="text-[10px] md:text-[11px] mt-2 space-y-0.5" style={{ color: "var(--color-stone-warm)" }}>
            {tenant?.siret && <div>SIRET : {tenant.siret}</div>}
            {tenant?.tva_intra && <div>TVA intra. : {tenant.tva_intra}</div>}
            {tenant?.ape_naf && <div>APE/NAF : {tenant.ape_naf}</div>}
          </div>
          <div className="text-[10px] md:text-[11px] font-semibold uppercase mt-3" style={{ letterSpacing: "0.18em" }}>
            Ticket de caisse
          </div>
          <div className="text-[10px] md:text-[11px] mt-1" style={{ color: "var(--color-stone-warm)" }}>
            {dateFmt} · {timeFmt}
          </div>
          <div className="text-[10px] md:text-[11px] mt-0.5 font-mono" style={{ color: "var(--color-stone-warm)" }}>
            {order.code}
          </div>
        </div>

        {/* Lignes articles */}
        <div className="py-4 md:py-5 space-y-2.5 md:space-y-3">
          {items.map((item) => (
            <div key={item.id} className="flex justify-between gap-3 text-sm">
              <div className="flex-1 min-w-0">
                <div className="font-medium font-display">{item.product_name_snapshot}</div>
                <div className="text-[11px]" style={{ color: "var(--color-stone-warm)" }}>
                  {item.unit === "kg" ? Number(item.qty).toFixed(2) : item.qty} {item.unit} × {formatEUR(Number(item.unit_price_ttc))} · TVA {item.vat_rate}%
                </div>
              </div>
              <div className="font-semibold tabular-nums">{formatEUR(Number(item.line_total_ttc))}</div>
            </div>
          ))}
        </div>

        {/* Totaux */}
        <div className="pt-3 border-t border-dashed space-y-1 text-sm" style={{ borderColor: "rgba(28,22,18,0.15)" }}>
          {Object.entries((order.vat_breakdown || {}) as Record<string, number>).map(([rate, amount]) => (
            <div key={rate} className="flex justify-between" style={{ color: "var(--color-stone-warm)" }}>
              <span>Dont TVA {rate}%</span>
              <span className="tabular-nums">{formatEUR(Number(amount))}</span>
            </div>
          ))}
          <div className="flex justify-between" style={{ color: "var(--color-stone-warm)" }}>
            <span>Total HT</span>
            <span className="tabular-nums">{formatEUR(Number(order.total_ht))}</span>
          </div>
          <div className="flex justify-between items-baseline pt-2.5 mt-1 border-t" style={{ borderColor: "rgba(28,22,18,0.08)" }}>
            <span className="text-sm font-semibold font-display uppercase" style={{ letterSpacing: "0.06em" }}>Total TTC</span>
            <span className="text-2xl md:text-[26px] font-medium font-display tabular-nums">{formatEUR(totalTTC)}</span>
          </div>
        </div>

        {/* QR code rescannable */}
        <div className="mt-5 pt-4 border-t border-dashed flex flex-col items-center" style={{ borderColor: "rgba(28,22,18,0.15)" }}>
          <TicketBarcode code={order.code} size={120} />
          <div className="mt-2.5 flex items-center gap-1.5 text-[10px]" style={{ color: "var(--color-stone-warm)" }}>
            <ScanLine className="w-3 h-3" />
            <span className="font-semibold uppercase" style={{ letterSpacing: "0.12em" }}>
              Rescanner pour réimporter
            </span>
          </div>
        </div>

        {/* Pied de ticket */}
        <div className="mt-4 pt-3 border-t border-dashed" style={{ borderColor: "rgba(28,22,18,0.15)" }}>
          {order.profiles?.full_name && (
            <div className="text-[10px] md:text-[11px] text-center mb-2" style={{ color: "var(--color-stone-warm)" }}>
              Servi par {order.profiles.full_name}
            </div>
          )}
          {totalTTC > 25 && (
            <div className="text-[10px] md:text-[11px] text-center font-medium" style={{ color: "var(--color-oxblood)" }}>
              Facture sur demande
            </div>
          )}
          <div className="text-center text-[10px] md:text-[11px] font-medium mt-2 italic" style={{ color: "var(--color-stone-warm)" }}>
            Merci de votre visite
          </div>
        </div>
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="rounded-2xl p-5 md:p-6"
      style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
    >
      {children}
    </div>
  );
}

function SectionTitle({ children, inline = false }: { children: React.ReactNode; inline?: boolean }) {
  return (
    <div
      className={inline ? "text-[10px] font-semibold uppercase" : "text-[10px] font-semibold uppercase mb-3"}
      style={{ color: "var(--color-stone-warm)", letterSpacing: "0.18em" }}
    >
      {children}
    </div>
  );
}

function Row({ icon: Icon, label, value, mono = false }: {
  icon: typeof Check; label: string; value: string; mono?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--color-stone-warm)" }} />
      <span className="text-xs flex-1" style={{ color: "var(--color-stone-warm)" }}>{label}</span>
      <span className={`text-sm ${mono ? "font-mono" : "font-medium"} truncate`}>{value}</span>
    </div>
  );
}

function KeyValue({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[10px] font-semibold uppercase mb-0.5" style={{ color: "var(--color-stone-warm)", letterSpacing: "0.1em" }}>
        {label}
      </div>
      <div className={`text-xs ${mono ? "font-mono" : ""}`}>{value}</div>
    </div>
  );
}

function statusLabel(status: string): string {
  const map: Record<string, string> = {
    paid: "Payé",
    awaiting_payment: "En attente",
    cancelled: "Annulé",
    failed: "Échec",
    refunded: "Remboursé",
    draft: "Brouillon",
  };
  return map[status] ?? status;
}
