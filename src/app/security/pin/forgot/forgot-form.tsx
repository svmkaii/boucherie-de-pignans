"use client";

import { useEffect, useState, useTransition } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2, ShieldAlert } from "lucide-react";
import { SecurityShell, PinInput, ErrorBanner } from "../_components";
import { resetPinViaQuestion } from "../actions";

type Step = "answer" | "newPin" | "confirm";

export function ForgotPinForm({
  next,
  question,
  lockedUntil,
}: {
  next: string;
  question: string;
  lockedUntil: string | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("answer");
  const [answer, setAnswer] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Compte à rebours en cas de verrou
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!lockedUntil) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);
  const lockMsLeft = lockedUntil ? Math.max(0, new Date(lockedUntil).getTime() - now) : 0;
  const isLocked = lockMsLeft > 0;

  function goNext() {
    setError(null);
    if (step === "answer") {
      if (!answer.trim()) { setError("Saisissez votre réponse."); return; }
      setStep("newPin");
      return;
    }
    if (step === "newPin") {
      if (newPin.length !== 4) { setError("Saisissez 4 chiffres."); return; }
      setStep("confirm");
      return;
    }
  }

  function submit() {
    setError(null);
    if (confirmPin.length !== 4) { setError("Confirmez les 4 chiffres."); return; }
    if (newPin !== confirmPin) {
      setError("Les deux PIN ne correspondent pas. Recommencez la confirmation.");
      setConfirmPin("");
      return;
    }
    startTransition(async () => {
      const res = await resetPinViaQuestion({ answer, newPin, confirmPin });
      if ("error" in res) {
        setError(res.error);
        return;
      }
      const dest: Route = (next.startsWith("/") ? next : "/") as Route;
      router.replace(dest);
      router.refresh();
    });
  }

  return (
    <SecurityShell
      eyebrow="Réinitialisation du PIN"
      title="Question de"
      italicAccent="récupération."
      subtitle="Répondez à la question que vous avez choisie pour pouvoir définir un nouveau PIN."
      icon="shield"
    >
      {isLocked ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13.5px]"
          style={{
            background: "rgba(150,43,48,0.08)",
            color: "var(--color-oxblood-deep)",
            boxShadow: "inset 0 0 0 0.5px rgba(150,43,48,0.18)",
          }}
        >
          <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-px" strokeWidth={2} />
          <span className="leading-snug">
            Trop d&apos;essais ratés. La réinitialisation est verrouillée pendant{" "}
            <strong>{formatDuration(lockMsLeft)}</strong>.
          </span>
        </div>
      ) : (
        <>
          {step === "answer" && (
            <form onSubmit={(e) => { e.preventDefault(); goNext(); }} noValidate>
              <div
                className="rounded-2xl p-4 mb-4"
                style={{
                  background: "rgba(28,22,18,0.04)",
                  boxShadow: "inset 0 0 0 1px rgba(28,22,18,0.06)",
                }}
              >
                <div
                  className="text-[10px] font-bold uppercase mb-1.5"
                  style={{ color: "var(--color-stone-warm)", letterSpacing: "0.18em" }}
                >
                  Votre question
                </div>
                <div className="font-display text-[16px] md:text-[17px] leading-snug" style={{ letterSpacing: "-0.012em" }}>
                  {question}
                </div>
              </div>

              <label
                htmlFor="answer"
                className="block mb-2 text-[11px] font-bold uppercase"
                style={{ color: "var(--color-ink)", letterSpacing: "0.18em" }}
              >
                Votre réponse
              </label>
              <input
                id="answer"
                type="text"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                autoFocus
                maxLength={200}
                placeholder="Saisissez votre réponse"
                className="input"
              />
              <p className="mt-1.5 text-[11.5px]" style={{ color: "var(--color-stone-warm)" }}>
                Insensible à la casse et aux accents.
              </p>

              {error && <ErrorBanner message={error} />}

              <PrimaryButton disabled={!answer.trim()} pending={false}>
                Continuer
                <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
              </PrimaryButton>

              <BackToVerify />
            </form>
          )}

          {step === "newPin" && (
            <form onSubmit={(e) => { e.preventDefault(); goNext(); }} noValidate>
              <div className="mb-4 text-[12.5px]" style={{ color: "var(--color-stone)" }}>
                Choisissez un nouveau PIN à 4 chiffres.
              </div>
              <PinInput
                value={newPin}
                onChange={setNewPin}
                onComplete={() => setTimeout(goNext, 80)}
                autoFocus
                mask={false}
              />
              {error && <ErrorBanner message={error} />}
              <div className="grid grid-cols-[auto_1fr] gap-2 mt-5">
                <SecondaryButton onClick={() => { setError(null); setStep("answer"); }}>
                  <ArrowLeft className="w-4 h-4" strokeWidth={2} />
                </SecondaryButton>
                <PrimaryButton disabled={newPin.length !== 4} pending={false} noTopMargin>
                  Continuer
                  <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
                </PrimaryButton>
              </div>
            </form>
          )}

          {step === "confirm" && (
            <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
              <div className="mb-4 text-[12.5px]" style={{ color: "var(--color-stone)" }}>
                Confirmez le nouveau PIN.
              </div>
              <PinInput
                value={confirmPin}
                onChange={setConfirmPin}
                onComplete={() => setTimeout(submit, 80)}
                autoFocus
                mask={true}
                disabled={pending}
              />
              {error && <ErrorBanner message={error} />}
              <div className="grid grid-cols-[auto_1fr] gap-2 mt-5">
                <SecondaryButton
                  onClick={() => { setError(null); setConfirmPin(""); setStep("newPin"); }}
                  disabled={pending}
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={2} />
                </SecondaryButton>
                <PrimaryButton disabled={pending} pending={pending} noTopMargin>
                  {pending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Enregistrement…
                    </>
                  ) : (
                    <>
                      <Check className="w-[17px] h-[17px]" strokeWidth={2.4} />
                      Définir le nouveau PIN
                    </>
                  )}
                </PrimaryButton>
              </div>
            </form>
          )}
        </>
      )}
    </SecurityShell>
  );
}

function BackToVerify() {
  return (
    <div className="mt-5 flex items-center justify-center">
      <Link
        href="/security/pin"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-colors"
        style={{ color: "var(--color-stone)" }}
      >
        <ArrowLeft className="w-3.5 h-3.5" strokeWidth={2} />
        <span>Je me souviens de mon PIN</span>
      </Link>
    </div>
  );
}

function PrimaryButton({
  children, disabled = false, pending = false, noTopMargin = false,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  pending?: boolean;
  noTopMargin?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className={`
        w-full h-[54px] rounded-2xl font-semibold flex items-center justify-center gap-2
        transition-all active:scale-[0.985]
        disabled:opacity-50 disabled:cursor-not-allowed text-[15px]
        ${noTopMargin ? "" : "mt-5"}
      `}
      style={{
        background: "var(--color-ink)",
        color: "var(--color-bone-2)",
        boxShadow: "var(--shadow-ink-cta)",
        letterSpacing: "-0.005em",
      }}
    >
      {children}
    </button>
  );
}

function SecondaryButton({
  children, onClick, disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="
        h-[54px] w-[54px] rounded-2xl flex items-center justify-center transition-all
        active:scale-[0.95] disabled:opacity-50 disabled:cursor-not-allowed
      "
      style={{
        background: "white",
        color: "var(--color-ink)",
        boxShadow: "inset 0 0 0 1px rgba(28,22,18,0.10), 0 1px 3px rgba(28,22,18,0.04)",
      }}
      aria-label="Étape précédente"
    >
      {children}
    </button>
  );
}

function formatDuration(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.ceil(s / 60);
  return `${m} min`;
}
