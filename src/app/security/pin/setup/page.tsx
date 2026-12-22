import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SetupPinForm } from "./setup-form";

export default async function PinSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, pin_hash")
    .eq("id", user.id)
    .single();
  if (!profile) redirect("/login");
  if (profile.role !== "owner") redirect("/scan");

  // Déjà un PIN ? On redirige vers la vérification.
  if (profile.pin_hash) {
    const url = next ? `/security/pin?next=${encodeURIComponent(next)}` : "/security/pin";
    redirect(url);
  }

  return <SetupPinForm next={next ?? "/"} />;
}
