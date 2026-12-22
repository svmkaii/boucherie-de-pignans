import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ResetPasswordForm, InvalidLinkPanel } from "./reset-form";

export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Si on arrive sur /reset-password sans avoir traversé /auth/confirm,
  // alors il n'y a pas de session de récupération valide. On affiche un
  // message clair plutôt que de rediriger en boucle.
  if (!user) {
    return <InvalidLinkPanel />;
  }

  // Le user a une session valide (issue du flow recovery). On laisse le
  // form gérer updateUser() côté client. Une fois le mot de passe changé,
  // on signe-out et on renvoie sur /login pour un re-login propre.
  return <ResetPasswordForm />;
}

// Force du dynamic — sinon Next pourrait servir une version statique
// pré-rendue sans tenir compte des cookies de session.
export const dynamic = "force-dynamic";
