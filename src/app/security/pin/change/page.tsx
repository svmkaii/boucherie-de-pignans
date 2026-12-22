import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ChangePinForm } from "./change-form";

export default async function PinChangePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, pin_hash, security_question")
    .eq("id", user.id)
    .single();
  if (!profile) redirect("/login");
  if (profile.role !== "owner") redirect("/scan");
  if (!profile.pin_hash) redirect("/security/pin/setup");

  return <ChangePinForm hasQuestion={!!profile.security_question} />;
}
