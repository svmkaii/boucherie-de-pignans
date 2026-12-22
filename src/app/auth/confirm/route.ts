// Handler appelé par Supabase après validation d'un lien email
// (reset password, magic link, signup confirmation…).
//
// Flow avec @supabase/ssr (PKCE) :
//   1. Server action appelle resetPasswordForEmail(email, { redirectTo:
//      `${APP_URL}/auth/confirm?next=/reset-password` })
//   2. Supabase envoie un mail avec un lien vers
//      `https://<project>.supabase.co/auth/v1/verify?token=…&type=recovery
//       &redirect_to=…/auth/confirm?next=/reset-password`
//   3. L'utilisateur clique → Supabase valide le token, puis redirige vers
//      `/auth/confirm?token_hash=…&type=recovery&next=/reset-password`
//   4. Ce handler appelle verifyOtp({ type, token_hash }) → cookies de
//      session écrits → redirect vers `next` (= /reset-password)
//   5. /reset-password peut alors appeler updateUser({ password }) sans se
//      soucier d'extraction de hash URL côté client.

import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { EmailOtpType } from "@supabase/supabase-js";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") || "/";

  // On valide que `next` est interne avant de rediriger dessus
  const safeNext = next.startsWith("/") ? next : "/";

  if (token_hash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) {
      const url = new URL(safeNext, request.url);
      return NextResponse.redirect(url);
    }
    // Token invalide / expiré : on envoie sur /login avec une raison
    const failUrl = new URL("/login", request.url);
    failUrl.searchParams.set("auth_error", "link_invalid");
    return NextResponse.redirect(failUrl);
  }

  // Paramètres manquants
  const failUrl = new URL("/login", request.url);
  failUrl.searchParams.set("auth_error", "missing_params");
  return NextResponse.redirect(failUrl);
}
