"use client";

import { useState, useTransition } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { SecurityShell, PinInput, ErrorBanner } from "../_components";
import { changePin } from "../actions";

type Step = "current" | "new" | "confirm" | "question";

export function ChangePinForm({ hasQuestion }: { hasQuestion: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("current");
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [updateQuestion, setUpdateQuestion] = useState(false);
  const [newQuestion, setNewQuestion] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [success, setSuccess] = useState(false);

  function goNext() {
    setError(null);
    if (step === "current") {
      if (currentPin.length !== 4) { setError("Saisissez votre PIN actuel."); return; }
      setStep("new");
      return;
    }
    if (step === "new") {
      if (newPin.length !== 4) { setError("Saisissez le nouveau PIN."); return; }
      if (newPin === currentPin) {
        setError("Le nouveau PIN doit être différent de l'actuel.");
        setNewPin("");
        return;
      }
      setStep("confirm");
      return;
    }
    if (step === "confirm") {
      if (confirmPin.length !== 4) { setError("Confirmez le nouveau PIN."); return; }
      if (newPin !== confirmPin) {
        setError("Les deux PIN ne correspondent pas.");
        setConfirmPin("");
        return;
      }
      if (updateQuestion) {
        setStep("question");
        return;
      }
      submit();
    }
  }

  function submit(includeQuestion = updateQuestion) {
    setError(null);
    if (includeQuestion) {
      if (!newQuestion.trim() || newQuestion.trim().length < 4) {
        setError("Nouvelle question trop courte.");
        return;
      }
      if (!newAnswer.trim() || newAnswer.trim().length < 2) {
        setError("Nouvelle réponse trop courte.");
        return;
      }
    }
    startTransition(async () => {
      const res = await changePin({
        currentPin, newPin, confirmPin,
        newQuestion: includeQuestion ? newQuestion : undefined,
        newAnswer: includeQuestion ? newAnswer : undefined,
      });
      if ("error" in res) {
        setError(res.error);
        // Si l'erreur concerne le PIN actuel, on remonte au début
        if (res.error.toLowerCase().includes("actuel")) {
          setCurrentPin("");
          setStep("current");
        }
        return;
      }
      setSuccess(true);
      setTimeout(() => {
        router.replace("/" as Route);
        router.refresh();
      }, 1200);
    });
  }

  if (success) {
    return (
      <SecurityShell
        eyebrow="PIN mis à jour"
        title="Nouveau PIN"
        italicAccent="enregistré."
        subtitle="Votre nouveau PIN est actif immédiatement."
        icon="shield"
      >
        <div
          className="rounded-2xl p-5 flex items-center gap-3 animate-fade-in"
          style={{
            background: "linear-gradient(135deg, rgba(85,107,47,0.12) 0%, rgba(85,107,47,0.06) 100%)",
            color: "var(--color-olive)",
            boxShadow: "inset 0 0 0 1px rgba(85,107,47,0.22)",
          }}
        >
          <span
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "var(--color-olive)", color: "white" }}
          >
            <Check className="w-5 h-5" strokeWidth={2.6} />
          </span>
          <div className="text-[13.5px] font-semibold">
            Redirection vers la caisse…
          </div>
        </div>
      </SecurityShell>
    );
  }

  return (
    <SecurityShell
      eyebrow="Modifier le PIN"
      title={
        step === "current" ? "PIN" :
        step === "new" ? "Nouveau" :
        step === "confirm" ? "Confirmation du" :
        "Question de"
      }
      italicAccent={
        step === "current" ? "actuel." :
        step === "new" ? "PIN." :
        step === "confirm" ? "nouveau PIN." :
        "récupération."
      }
      subtitle={
        step === "current"
          ? "Saisissez votre PIN actuel pour autoriser le changement."
          : step === "new"
            ? "Choisissez 4 nouveaux chiffres. Évitez les combinaisons évidentes."
            : step === "confirm"
              ? "Saisissez le nouveau PIN une seconde fois pour valider."
              : "Nouvelle question et réponse de récupération."
      }
      icon="key"
    >
      {step === "current" && (
        <form onSubmit={(e) => { e.preventDefault(); goNext(); }} noValidate>
          <PinInput
            value={currentPin}
            onChange={setCurrentPin}
            onComplete={() => setTimeout(goNext, 80)}
            autoFocus
            mask={true}
          />
          {error && <ErrorBanner message={error} />}
          <PrimaryButton disabled={currentPin.length !== 4}>
            Continuer
            <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
          </PrimaryButton>
          <div className="mt-5 flex items-center justify-center">
            <Link
              href="/security/pin/forgot"
              className="text-[12.5px] font-semibold"
              style={{ color: "var(--color-stone)" }}
            >
              PIN oublié ?
            </Link>
          </div>
        </form>
      )}

      {step === "new" && (
        <form onSubmit={(e) => { e.preventDefault(); goNext(); }} noValidate>
          <PinInput
            value={newPin}
            onChange={setNewPin}
            onComplete={() => setTimeout(goNext, 80)}
            autoFocus
            mask={false}
          />
          {error && <ErrorBanner message={error} />}
          {hasQuestion && (
            <label
              className="flex items-center gap-2 mt-4 text-[12.5px] cursor-pointer select-none"
              style={{ color: "var(--color-stone)" }}
            >
              <input
                type="checkbox"
                checked={updateQuestion}
                onChange={(e) => setUpdateQuestion(e.target.checked)}
                className="w-4 h-4 accent-current"
              />
              <span>Modifier aussi la question de récupération</span>
            </label>
          )}
          <div className="grid grid-cols-[auto_1fr] gap-2 mt-5">
            <SecondaryButton onClick={() => { setError(null); setStep("current"); }}>
              <ArrowLeft className="w-4 h-4" strokeWidth={2} />
            </SecondaryButton>
            <PrimaryButton disabled={newPin.length !== 4} noTopMargin>
              Continuer
              <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
            </PrimaryButton>
          </div>
        </form>
      )}

      {step === "confirm" && (
        <form onSubmit={(e) => { e.preventDefault(); goNext(); }} noValidate>
          <PinInput
            value={confirmPin}
            onChange={setConfirmPin}
            onComplete={() => setTimeout(goNext, 80)}
            autoFocus
            mask={true}
            disabled={pending}
          />
          {error && <ErrorBanner message={error} />}
          <div className="grid grid-cols-[auto_1fr] gap-2 mt-5">
            <SecondaryButton
              onClick={() => { setError(null); setConfirmPin(""); setStep("new"); }}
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
              ) : updateQuestion ? (
                <>
                  Continuer
                  <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
                </>
              ) : (
                <>
                  <Check className="w-[17px] h-[17px]" strokeWidth={2.4} />
                  Valider
                </>
              )}
            </PrimaryButton>
          </div>
        </form>
      )}

      {step === "question" && (
        <form onSubmit={(e) => { e.preventDefault(); submit(true); }} noValidate>
          <div className="space-y-4">
            <Field
              id="new-question"
              label="Nouvelle question"
              value={newQuestion}
              onChange={setNewQuestion}
              placeholder="Ex. Le prénom de mon premier chien ?"
              maxLength={200}
              autoFocus
            />
            <Field
              id="new-answer"
              label="Nouvelle réponse"
              value={newAnswer}
              onChange={setNewAnswer}
              placeholder="Ex. Marguerite"
              maxLength={200}
              hint="Insensible à la casse et aux accents."
            />
          </div>
          {error && <ErrorBanner message={error} />}
          <div className="grid grid-cols-[auto_1fr] gap-2 mt-5">
            <SecondaryButton onClick={() => { setError(null); setStep("confirm"); }} disabled={pending}>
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
                  Tout enregistrer
                </>
              )}
            </PrimaryButton>
          </div>
        </form>
      )}
    </SecurityShell>
  );
}

function Field({
  id, label, value, onChange, placeholder, maxLength, autoFocus, hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  autoFocus?: boolean;
  hint?: string;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block mb-2 text-[11px] font-bold uppercase"
        style={{ color: "var(--color-ink)", letterSpacing: "0.18em" }}
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        autoFocus={autoFocus}
        className="input"
      />
      {hint && (
        <p className="mt-1.5 text-[11.5px]" style={{ color: "var(--color-stone-warm)" }}>
          {hint}
        </p>
      )}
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
