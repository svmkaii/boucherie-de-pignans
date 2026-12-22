import { redirect } from "next/navigation";
import { Beef, UserX } from "lucide-react";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { ReturnHomeButton } from "./return-home-button";

export const dynamic = "force-dynamic";

export default async function AccountDisabledPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const profile = await getCurrentProfile();
  if (profile?.is_active) redirect("/");

  return (
    <div
      className="min-h-screen flex items-center justify-center px-6"
      style={{ background: "var(--color-bone)" }}
    >
      <div className="w-full max-w-sm animate-fade-up">
        <div className="text-center mb-7">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5"
            style={{ background: "var(--color-ink)", color: "var(--color-bone-2)" }}
          >
            <Beef className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-medium font-display">NOQTA POS</h1>
          <p className="text-sm mt-1" style={{ color: "var(--color-stone-warm)" }}>
            Boucherie
          </p>
        </div>

        <div
          className="rounded-2xl p-5 text-center"
          style={{
            background: "rgba(150,43,48,0.06)",
            border: "1px solid rgba(150,43,48,0.18)",
          }}
        >
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center mx-auto mb-3"
            style={{ background: "var(--color-oxblood)", color: "var(--color-bone-2)" }}
          >
            <UserX className="w-5 h-5" />
          </div>
          <h2
            className="text-base font-semibold font-display"
            style={{ color: "var(--color-oxblood)" }}
          >
            Compte désactivé
          </h2>
          <p
            className="text-[13px] mt-2 leading-relaxed"
            style={{ color: "var(--color-ink)" }}
          >
            Votre accès à NOQTA POS a été désactivé par le gérant.
            Connectez-vous avec un autre compte ou contactez la personne
            responsable de votre boucherie pour récupérer l'accès.
          </p>
        </div>

        <div className="mt-5">
          <ReturnHomeButton />
        </div>

        <p
          className="text-[11px] text-center mt-7"
          style={{ color: "var(--color-stone-warm)" }}
        >
          Si vous pensez qu'il s'agit d'une erreur, contactez le gérant.
        </p>
      </div>
    </div>
  );
}
