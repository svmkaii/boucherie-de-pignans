import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { TenantView } from "./tenant-view";
import type { Tenant } from "@/lib/types";

export default async function AdminTenantPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", user.id)
    .single();
  if (me?.role !== "owner") redirect("/");

  const { data: tenant, error } = await supabase
    .from("tenants")
    .select("*")
    .eq("id", me.tenant_id)
    .single();

  if (error || !tenant) {
    return (
      <div className="animate-fade-up">
        <div className="rounded-2xl p-4 text-sm" style={{ background: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)" }}>
          Impossible de charger la fiche entreprise. La migration multi-tenant (0004) est probablement pas encore appliquée.
        </div>
      </div>
    );
  }

  return <TenantView tenant={tenant as Tenant} />;
}
