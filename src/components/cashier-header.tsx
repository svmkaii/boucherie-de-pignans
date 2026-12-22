"use client";

import { Beef, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import type { Profile } from "@/lib/types";
import { useDialog } from "@/components/dialog-provider";

export function CashierHeader({ profile }: { profile: Profile }) {
  const router = useRouter();
  const dialog = useDialog();

  const signOut = async () => {
    const ok = await dialog.confirm({
      title: "Se déconnecter ?",
      message: "Tu devras retaper ton mot de passe pour reprendre les ventes.",
      confirmLabel: "Déconnexion",
      cancelLabel: "Rester connecté",
      destructive: true,
    });
    if (!ok) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <header className="px-6 md:px-10 pt-10 pb-5 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            background: "linear-gradient(135deg, #962B30 0%, #6E1F23 100%)",
            color: "var(--color-bone-2)",
            boxShadow: "0 8px 18px -4px rgba(150,43,48,0.55), inset 0 0.5px 0 rgba(255,255,255,0.18)",
          }}
        >
          <Beef className="w-6 h-6" strokeWidth={2.2} />
        </div>
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase" style={{ color: "var(--color-stone-warm)", letterSpacing: "0.18em" }}>
            Boucherie de Pignans
          </div>
          <div className="text-[17px] font-display leading-tight truncate" style={{ letterSpacing: "-0.012em" }}>
            {profile.full_name}
          </div>
        </div>
      </div>
      <button
        onClick={signOut}
        className="px-4 h-11 rounded-xl flex items-center gap-2 text-sm font-semibold transition-colors shrink-0"
        style={{ background: "rgba(28,22,18,0.05)", color: "var(--color-ink)" }}
        aria-label="Déconnexion"
      >
        <LogOut className="w-4 h-4" />
        <span className="hidden md:inline">Déconnexion</span>
      </button>
    </header>
  );
}
