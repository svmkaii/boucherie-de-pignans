import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/audit";

export async function POST() {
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

  const { data, error } = await supabase.rpc("verify_order_chain");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const row = Array.isArray(data) ? data[0] : data;
  const broken = Number(row?.total_broken ?? 0);
  const total = Number(row?.total_signed ?? 0);

  await logEvent(broken > 0 ? "chain.broken" : "chain.verified", {
    total_signed: total,
    total_broken: broken,
    first_broken_sequence_no: row?.first_broken_sequence_no ?? null,
    first_broken_order_code: row?.first_broken_order_code ?? null,
  });

  return NextResponse.json({
    ok: broken === 0,
    total_signed: total,
    total_broken: broken,
    first_broken_sequence_no: row?.first_broken_sequence_no ?? null,
    first_broken_order_code: row?.first_broken_order_code ?? null,
    last_row_hash: row?.last_row_hash ?? null,
  });
}
