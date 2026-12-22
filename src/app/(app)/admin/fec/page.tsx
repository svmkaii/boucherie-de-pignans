import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { FECView } from "./fec-view";
import type { FECExport } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminFECPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "owner") redirect("/");

  const { data: exports_ } = await supabase
    .from("fec_exports")
    .select("*")
    .order("requested_at", { ascending: false })
    .limit(200);

  return <FECView exports={(exports_ || []) as FECExport[]} />;
}
