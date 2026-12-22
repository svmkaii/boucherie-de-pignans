import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ClosuresView } from "./closures-view";
import type { Closure } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminClosuresPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "owner") redirect("/");

  const { data: closures } = await supabase
    .from("closures")
    .select("*")
    .order("signed_at", { ascending: false })
    .limit(200);

  return <ClosuresView closures={(closures || []) as Closure[]} />;
}
