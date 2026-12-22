import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logEvent } from "@/lib/audit";

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

const bodySchema = z.object({
  kind: z.enum(["daily", "monthly", "annual"]),
  period_start: z.string().regex(dateRegex, "Format attendu YYYY-MM-DD"),
  period_end: z.string().regex(dateRegex, "Format attendu YYYY-MM-DD"),
});

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "owner") {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Paramètres invalides" },
      { status: 400 },
    );
  }

  await logEvent("closure.requested", {
    kind: parsed.data.kind,
    period_start: parsed.data.period_start,
    period_end: parsed.data.period_end,
  });

  const { data, error } = await supabase.rpc("close_period", {
    p_kind: parsed.data.kind,
    p_period_start: parsed.data.period_start,
    p_period_end: parsed.data.period_end,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  revalidateTag("db-health");

  return NextResponse.json({ ok: true, closure: data });
}
