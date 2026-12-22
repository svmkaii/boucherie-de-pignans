import { redirect } from "next/navigation";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { UsersAdminView } from "./users-admin-view";

export default async function AdminUsersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "owner") redirect("/");

  const { data: profiles } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: false });

  // Récupère les emails depuis auth (non exposé via le client RLS)
  const admin = createAdminClient();
  const { data: authList } = await admin.auth.admin.listUsers({ perPage: 200 });
  const emailById = new Map<string, string>();
  for (const u of authList?.users ?? []) {
    if (u.email) emailById.set(u.id, u.email);
  }
  const profilesWithEmail = (profiles ?? []).map(p => ({
    ...p,
    email: emailById.get(p.id) ?? null,
  }));

  return <UsersAdminView profiles={profilesWithEmail} currentUserId={user.id} />;
}
