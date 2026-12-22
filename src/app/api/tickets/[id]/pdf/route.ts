import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { renderTicketPDF } from "@/lib/ticket-pdf";
import { sha256Hex } from "@/lib/fec";

export const dynamic = "force-dynamic";
// Le rendu PDF nécessite l'environnement Node (PDFKit / @react-pdf/renderer
// ne tourne pas dans le runtime Edge).
export const runtime = "nodejs";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  // Charge l'order (RLS garantit que l'utilisateur a le droit de le voir)
  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .select(
      "id, tenant_id, code, status, created_at, paid_at, total_ht, total_ttc, total_vat, vat_breakdown, payment_method, sequence_no, row_hash, signed_at, cashier_id",
    )
    .eq("id", id)
    .single();

  if (orderErr || !order) {
    return NextResponse.json({ error: "Ticket introuvable" }, { status: 404 });
  }

  // Lignes
  const { data: items, error: itemsErr } = await supabase
    .from("order_items")
    .select(
      "id, product_name_snapshot, qty, unit, unit_price_ttc, vat_rate, line_total_ttc, line_total_ht, line_vat_amount",
    )
    .eq("order_id", id)
    .order("id", { ascending: true });

  if (itemsErr) {
    return NextResponse.json({ error: itemsErr.message }, { status: 500 });
  }

  // Tenant (mentions légales du ticket)
  const { data: tenant, error: tenantErr } = await supabase
    .from("tenants")
    .select(
      "raison_sociale, forme_juridique, adresse_ligne1, adresse_ligne2, code_postal, ville, pays, siret, tva_intra, ape_naf, telephone, email",
    )
    .eq("id", order.tenant_id)
    .single();

  if (tenantErr || !tenant) {
    return NextResponse.json({ error: "Tenant introuvable" }, { status: 500 });
  }

  // Caissier
  const { data: cashier } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", order.cashier_id)
    .maybeSingle();

  // Si déjà archivé, on resert le PDF stocké pour garantir l'identité du fichier
  const { data: existingArchive } = await supabase
    .from("pdf_archives")
    .select("storage_path, sha256")
    .eq("order_id", id)
    .maybeSingle();

  if (existingArchive) {
    const { data: blob, error: dlErr } = await supabase
      .storage
      .from("tickets")
      .download(existingArchive.storage_path);
    if (!dlErr && blob) {
      const ab = await blob.arrayBuffer();
      return new NextResponse(ab, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="${order.code}.pdf"`,
          "X-Ticket-PDF-SHA256": existingArchive.sha256,
          "X-Ticket-PDF-Source": "archive",
        },
      });
    }
    // Si le download échoue (objet manquant), on tombe en re-génération.
  }

  // Génération
  const pdfBytes = await renderTicketPDF({
    order: {
      code: order.code,
      created_at: order.created_at,
      paid_at: order.paid_at,
      total_ht: order.total_ht,
      total_ttc: order.total_ttc,
      total_vat: order.total_vat,
      vat_breakdown: order.vat_breakdown,
      payment_method: order.payment_method,
      status: order.status,
      sequence_no: order.sequence_no,
      row_hash: order.row_hash,
      signed_at: order.signed_at,
    },
    items: items ?? [],
    tenant,
    cashierName: cashier?.full_name ?? null,
  });

  const sha = await sha256Hex(pdfBytes);

  // Path : tickets/{tenant_id}/{YYYY}/{MM}/{order_code}.pdf
  const dateRef = new Date(order.paid_at ?? order.created_at);
  const yyyy = String(dateRef.getFullYear());
  const mm = String(dateRef.getMonth() + 1).padStart(2, "0");
  const path = `${order.tenant_id}/${yyyy}/${mm}/${order.code}.pdf`;

  // On archive seulement si l'order est paid (sinon, ticket "preview" non
  // archivable — pas d'inaltérabilité requise tant qu'on n'est pas signé).
  if (order.status === "paid" && order.sequence_no != null) {
    const { error: upErr } = await supabase
      .storage
      .from("tickets")
      .upload(path, pdfBytes, {
        contentType: "application/pdf",
        upsert: false,
      });

    if (!upErr) {
      // upload OK : on enregistre l'archive (déclenche audit JET ticket.pdf_archived)
      const { error: insErr } = await supabase.from("pdf_archives").insert({
        tenant_id: order.tenant_id,
        order_id: order.id,
        storage_path: path,
        sha256: sha,
        file_size_bytes: pdfBytes.byteLength,
        archived_by: user.id,
      });
      if (insErr) {
        console.error("[ticket-pdf] insert archive failed", insErr.message);
      }
    } else if (!/Duplicate|already exists/i.test(upErr.message)) {
      // Toute autre erreur upload : on log mais on ne bloque pas la réponse.
      console.error("[ticket-pdf] storage upload failed", upErr.message);
    }
  }

  return new NextResponse(pdfBytes as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${order.code}.pdf"`,
      "X-Ticket-PDF-SHA256": sha,
      "X-Ticket-PDF-Source": "fresh",
    },
  });
}
