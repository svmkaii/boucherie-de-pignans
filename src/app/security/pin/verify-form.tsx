"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, HelpCircle, Loader2, ShieldAlert } from "lucide-react";
import { SecurityShell, PinInput, ErrorBanner } from "./_components";
import { verifyPin } from "./actions";

export function VerifyPinForm({
  next,
  lockedUntil,
  reauth,
}: {
  next: string;
  lockedUntil: string | null;
  reauth: boolean;
}) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Pour les locks : compte à rebours visible
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!lockedUntil) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);
  const lockMsLeft = lockedUntil ? Math.max(0, new Date(lockedUntil).getTime() - now) : 0;
  const isLocked = lockMsLeft > 0;

  // Pour éviter de soumettre 2x si l'utilisateur tape vite après onComplete
  const submittedRef = useRef<string | null>(null);

  function submit(value: string) {
    if (isLocked) return;
    if (value.length !== 4) return;
    if (submittedRef.current === value) return;
    submittedRef.current = value;
    setError(null);
    startTransition(async () => {
      const res = await verifyPin({ pin: value });
      if ("error" in res) {
        setError(res.error);
        setPin("");
        submittedRef.current = null;
        if (res.lockedUntil) router.refresh();
        return;
      }
      // Succès : redirection vers next, refresh pour invalider la RSC
      const dest: Route = (next.startsWith("/") ? next : "/") as Route;
      router.replace(dest);
      router.refresh();
    });
  }

  return (
    <SecurityShell
      eyebrow={reauth ? "Confirmation requise" : "Authentification gérant"}
      title={reauth ? "Confirmez votre" : "Entrez votre"}
      italicAccent="PIN."
      subtitle={
        reauth
          ? "Cette zone est sensible. Saisissez votre PIN pour continuer."
          : "Pour finaliser votre connexion, saisissez votre code à 4 chiffres."
      }
      icon={reauth ? "shield" : "key"}
    >
      <form
        onSubmit={(e) => { e.preventDefault(); submit(pin); }}
        noValidate
      >
        <PinInput
          value={pin}
          onChange={setPin}
          onComplete={submit}
          autoFocus
          disabled={isLocked || pending}
          ariaLabel="PIN gérant à 4 chiffres"
        />

        {isLocked && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13.5px]"
            style={{
              background: "rgba(150,43,48,0.08)",
              color: "var(--color-oxblood-deep)",
              boxShadow: "inset 0 0 0 0.5px rgba(150,43,48,0.18)",
            }}
          >
            <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-px" strokeWidth={2} />
            <span className="leading-snug">
              Trop d&apos;essais ratés. Réessaie dans <strong>{formatDuration(lockMsLeft)}</strong>{" "}
              ou utilise « PIN oublié ».
            </span>
          </div>
        )}

        {error && !isLocked && <ErrorBanner message={error} />}

        <button
          type="submit"
          disabled={pending || pin.length !== 4 || isLocked}
          className="
            w-full h-[54px] rounded-2xl font-semibold flex items-center justify-center gap-2
            transition-all active:scale-[0.985]
            disabled:opacity-50 disabled:cursor-not-allowed text-[15px] mt-5
          "
          style={{
            background: "var(--color-ink)",
            color: "var(--color-bone-2)",
            boxShadow: "var(--shadow-ink-cta)",
            letterSpacing: "-0.005em",
          }}
        >
          {pending ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Vérification…
            </>
          ) : (
            <>
              Valider
              <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
            </>
          )}
        </button>

        <div className="mt-5 flex items-center justify-center">
          <Link
            href="/security/pin/forgot"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-colors"
            style={{ color: "var(--color-stone)" }}
          >
            <HelpCircle className="w-3.5 h-3.5" strokeWidth={2} />
            <span>PIN oublié ?</span>
          </Link>
        </div>
      </form>
    </SecurityShell>
  );
}

function formatDuration(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.ceil(s / 60);
  return `${m} min`;
}
