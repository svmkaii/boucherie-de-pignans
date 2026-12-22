import "server-only";
import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { Order, OrderItem, Tenant } from "@/lib/types";

// Format ticket thermique 80 mm × 200 mm (en points : 1 mm ≈ 2,8346 pt)
const TICKET_WIDTH = 226.77;   // 80 mm
const TICKET_HEIGHT = 566.93;  // 200 mm

const COLORS = {
  ink: "#1c1612",
  muted: "#6b6259",
  faint: "#a39a90",
  rule: "#cfc7be",
  oxblood: "#962b30",
};

const styles = StyleSheet.create({
  page: {
    paddingTop: 14,
    paddingBottom: 14,
    paddingHorizontal: 12,
    fontFamily: "Helvetica",
    fontSize: 8,
    lineHeight: 1.35,
    color: COLORS.ink,
  },

  // Header
  header: { alignItems: "center" },
  raisonSociale: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 0.4,
    textTransform: "uppercase",
    textAlign: "center",
  },
  formeJuridique: {
    fontSize: 7,
    color: COLORS.muted,
    marginTop: 1,
    textAlign: "center",
  },
  legalBlock: { marginTop: 6, alignItems: "center" },
  legalLine: { fontSize: 7, color: COLORS.muted, textAlign: "center" },
  legalLineCompact: { fontSize: 6.5, color: COLORS.faint, textAlign: "center" },

  // Rules
  ruleSolid: {
    borderTopWidth: 0.5,
    borderTopColor: COLORS.rule,
    marginVertical: 8,
  },
  ruleDashed: {
    borderTopWidth: 0.5,
    borderTopColor: COLORS.rule,
    borderStyle: "dashed",
    marginVertical: 8,
  },

  // Meta (ticket # + date)
  metaCol: { gap: 1 },
  metaLabel: {
    fontSize: 6.5,
    color: COLORS.faint,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  metaValue: { fontSize: 9, fontFamily: "Helvetica-Bold" },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },

  // Items
  itemsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 3,
    borderBottomWidth: 0.5,
    borderBottomColor: COLORS.rule,
    marginBottom: 4,
  },
  itemsHeaderText: {
    fontSize: 6.5,
    color: COLORS.faint,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  itemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 5,
  },
  itemMain: { flexDirection: "column", flex: 1, paddingRight: 6 },
  itemName: { fontFamily: "Helvetica-Bold", fontSize: 8.5, lineHeight: 1.25 },
  itemDetail: { fontSize: 7, color: COLORS.muted, marginTop: 1 },
  itemTotal: { fontFamily: "Helvetica-Bold", fontSize: 8.5 },

  // Totaux
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
    marginBottom: 1,
  },
  totalRowMuted: {
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: COLORS.muted,
    marginBottom: 1,
  },
  totalTTCWrap: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 0.7,
    borderTopColor: COLORS.ink,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  totalTTCLabel: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  totalTTCValue: { fontSize: 14, fontFamily: "Helvetica-Bold" },

  // Paiement
  payRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 8,
  },

  // Ticket label + facture
  ticketLabel: {
    textAlign: "center",
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  noteFacture: {
    textAlign: "center",
    fontSize: 7.5,
    color: COLORS.oxblood,
    marginTop: 2,
    fontFamily: "Helvetica-Bold",
  },
  cashier: {
    textAlign: "center",
    fontSize: 7,
    color: COLORS.muted,
    marginTop: 4,
  },

  // Signature NF525
  sigBlock: { marginTop: 8 },
  sigLabel: {
    fontFamily: "Helvetica-Bold",
    fontSize: 6.5,
    color: COLORS.muted,
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginBottom: 2,
    textAlign: "center",
  },
  sigLine: { fontSize: 6.5, color: COLORS.muted, textAlign: "center" },
  sigMono: {
    fontFamily: "Courier",
    fontSize: 5.5,
    color: COLORS.faint,
    textAlign: "center",
    marginTop: 2,
  },
});

const fmtEUR = (n: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);

const fmtQty = (n: number, unit: string) => {
  if (unit === "kg" || unit === "l") return n.toFixed(3).replace(".", ",");
  if (unit === "g" || unit === "ml") return Math.round(n).toString();
  return n.toFixed(0);
};

interface TicketPDFProps {
  order: Pick<
    Order,
    | "code" | "created_at" | "paid_at" | "total_ht" | "total_ttc" | "total_vat"
    | "vat_breakdown" | "payment_method" | "status" | "sequence_no"
    | "row_hash" | "signed_at"
  >;
  items: Pick<
    OrderItem,
    | "id" | "product_name_snapshot" | "qty" | "unit"
    | "unit_price_ttc" | "vat_rate" | "line_total_ttc" | "line_total_ht" | "line_vat_amount"
  >[];
  tenant: Pick<
    Tenant,
    | "raison_sociale" | "forme_juridique" | "adresse_ligne1" | "adresse_ligne2"
    | "code_postal" | "ville" | "pays" | "siret" | "tva_intra" | "ape_naf"
    | "telephone" | "email"
  >;
  cashierName?: string | null;
}

function TicketDocument({ order, items, tenant, cashierName }: TicketPDFProps) {
  const dateRef = order.paid_at ?? order.created_at;
  const date = new Date(dateRef);
  const dateStr = date.toLocaleDateString("fr-FR", {
    day: "2-digit", month: "2-digit", year: "numeric",
  });
  const timeStr = date.toLocaleTimeString("fr-FR", {
    hour: "2-digit", minute: "2-digit",
  });

  const ttc = Number(order.total_ttc);
  const ht = Number(order.total_ht);
  const vat = Number(order.total_vat);
  const breakdown = (order.vat_breakdown ?? {}) as Record<string, number>;
  const ratesSorted = Object.keys(breakdown).sort((a, b) => Number(a) - Number(b));

  const villeLine = [tenant.code_postal, tenant.ville].filter(Boolean).join(" ");
  const factureSurDemande = ttc > 25;

  return (
    <Document
      title={`Ticket ${order.code}`}
      author={tenant.raison_sociale}
      subject="Ticket de caisse NF525"
    >
      <Page size={[TICKET_WIDTH, TICKET_HEIGHT]} style={styles.page} wrap={false}>
        {/* En-tête */}
        <View style={styles.header}>
          <Text style={styles.raisonSociale}>{tenant.raison_sociale}</Text>
          {tenant.forme_juridique ? (
            <Text style={styles.formeJuridique}>{tenant.forme_juridique}</Text>
          ) : null}

          <View style={styles.legalBlock}>
            {tenant.adresse_ligne1 ? (
              <Text style={styles.legalLine}>{tenant.adresse_ligne1}</Text>
            ) : null}
            {tenant.adresse_ligne2 ? (
              <Text style={styles.legalLine}>{tenant.adresse_ligne2}</Text>
            ) : null}
            {villeLine ? <Text style={styles.legalLine}>{villeLine}</Text> : null}
            {tenant.telephone ? (
              <Text style={styles.legalLine}>{tenant.telephone}</Text>
            ) : null}
          </View>

          <View style={[styles.legalBlock, { marginTop: 4 }]}>
            {tenant.siret ? (
              <Text style={styles.legalLineCompact}>SIRET {tenant.siret}</Text>
            ) : null}
            {tenant.tva_intra ? (
              <Text style={styles.legalLineCompact}>TVA {tenant.tva_intra}</Text>
            ) : null}
            {tenant.ape_naf ? (
              <Text style={styles.legalLineCompact}>APE/NAF {tenant.ape_naf}</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.ruleDashed} />

        {/* Métadonnées : ticket # + date */}
        <View style={styles.metaRow}>
          <View style={styles.metaCol}>
            <Text style={styles.metaLabel}>Ticket</Text>
            <Text style={styles.metaValue}>{order.code}</Text>
          </View>
          <View style={[styles.metaCol, { alignItems: "flex-end" }]}>
            <Text style={styles.metaLabel}>Date</Text>
            <Text style={styles.metaValue}>{dateStr} · {timeStr}</Text>
          </View>
        </View>

        <View style={styles.ruleSolid} />

        {/* Lignes */}
        <View style={styles.itemsHeader}>
          <Text style={styles.itemsHeaderText}>Article</Text>
          <Text style={styles.itemsHeaderText}>Total</Text>
        </View>
        <View>
          {items.map((it) => (
            <View key={it.id} style={styles.itemRow}>
              <View style={styles.itemMain}>
                <Text style={styles.itemName}>{it.product_name_snapshot}</Text>
                <Text style={styles.itemDetail}>
                  {fmtQty(Number(it.qty), it.unit)} {it.unit} × {fmtEUR(Number(it.unit_price_ttc))}
                  {"  ·  "}TVA {it.vat_rate}%
                </Text>
              </View>
              <Text style={styles.itemTotal}>{fmtEUR(Number(it.line_total_ttc))}</Text>
            </View>
          ))}
        </View>

        <View style={styles.ruleDashed} />

        {/* Totaux */}
        <View style={styles.totalRow}>
          <Text>Total HT</Text>
          <Text>{fmtEUR(ht)}</Text>
        </View>
        {ratesSorted.map((rate) => (
          <View key={rate} style={styles.totalRowMuted}>
            <Text>Dont TVA {rate}%</Text>
            <Text>{fmtEUR(Number(breakdown[rate]))}</Text>
          </View>
        ))}
        <View style={styles.totalRowMuted}>
          <Text>Total TVA</Text>
          <Text>{fmtEUR(vat)}</Text>
        </View>
        <View style={styles.totalTTCWrap}>
          <Text style={styles.totalTTCLabel}>Total TTC</Text>
          <Text style={styles.totalTTCValue}>{fmtEUR(ttc)}</Text>
        </View>

        <View style={styles.ruleDashed} />

        {/* Paiement */}
        <View style={styles.payRow}>
          <Text>
            Paiement :{" "}
            {order.payment_method === "sumup"
              ? "carte (SumUp)"
              : order.payment_method === "cash"
                ? "espèces"
                : (order.payment_method ?? "—")}
          </Text>
          <Text>{order.status === "paid" ? "Payé" : (order.status ?? "")}</Text>
        </View>

        <View style={styles.ruleDashed} />

        <Text style={styles.ticketLabel}>Ticket de caisse</Text>
        {factureSurDemande ? (
          <Text style={styles.noteFacture}>Facture sur demande</Text>
        ) : null}
        {cashierName ? (
          <Text style={styles.cashier}>Caissier : {cashierName}</Text>
        ) : null}

        {/* Signature NF525 */}
        <View style={styles.sigBlock}>
          <View style={styles.ruleDashed} />
          <Text style={styles.sigLabel}>Signature NF525</Text>
          {order.sequence_no != null ? (
            <Text style={styles.sigLine}>N° séquentiel : {order.sequence_no}</Text>
          ) : null}
          {order.signed_at ? (
            <Text style={styles.sigLine}>
              Signé le{" "}
              {new Date(order.signed_at).toLocaleString("fr-FR", {
                day: "2-digit", month: "2-digit", year: "numeric",
                hour: "2-digit", minute: "2-digit", second: "2-digit",
              })}
            </Text>
          ) : null}
          {order.row_hash ? (
            <Text style={styles.sigMono}>{order.row_hash}</Text>
          ) : null}
        </View>
      </Page>
    </Document>
  );
}

export async function renderTicketPDF(props: TicketPDFProps): Promise<Uint8Array> {
  const buffer = await renderToBuffer(<TicketDocument {...props} />);
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}
