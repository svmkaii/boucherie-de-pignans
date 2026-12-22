import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VerifyPinForm } from "./verify-form";

export default async function PinVerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reauth?: string }>;
}) {
  const { next, reauth } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, pin_hash, pin_locked_until")
    .eq("id", user.id)
    .single();

  if (!profile) redirect("/login");
  if (profile.role !== "owner") redirect("/scan");

  // Pas encore de PIN configuré → on envoie sur le setup
  if (!profile.pin_hash) {
    const url = next ? `/security/pin/setup?next=${encodeURIComponent(next)}` : "/security/pin/setup";
    redirect(url);
  }

  const lockedUntil = profile.pin_locked_until && new Date(profile.pin_locked_until) > new Date()
    ? profile.pin_locked_until
    : null;

  return (
    <VerifyPinForm
      next={next ?? "/"}
      lockedUntil={lockedUntil}
      reauth={reauth === "1"}
    />
  );
}
