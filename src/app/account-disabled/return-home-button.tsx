"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Home, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function ReturnHomeButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function handleClick() {
    setPending(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      className="w-full py-4 rounded-2xl font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60"
      style={{
        background: "var(--color-ink)",
        color: "var(--color-bone-2)",
        boxShadow: "0 15px 35px -10px rgba(28,22,18,0.4)",
      }}
    >
      {pending ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : (
        <Home className="w-4 h-4" />
      )}
      Retour à la page d'accueil
    </button>
  );
}
