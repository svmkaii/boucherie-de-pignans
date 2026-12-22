import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ForgotPinForm } from "./forgot-form";

export default async function PinForgotPage({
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
    .select("role, pin_hash, security_question, pin_locked_until")
    .eq("id", user.id)
    .single();
  if (!profile) redirect("/login");
  if (profile.role !== "owner") redirect("/scan");

  // Pas de PIN encore configuré → reset n'a pas de sens, on envoie sur setup
  if (!profile.pin_hash || !profile.security_question) {
    redirect("/security/pin/setup");
  }

  const lockedUntil = profile.pin_locked_until && new Date(profile.pin_locked_until) > new Date()
    ? profile.pin_locked_until
    : null;

  return (
    <ForgotPinForm
      next={next ?? "/"}
      question={profile.security_question}
      lockedUntil={lockedUntil}
    />
  );
}
