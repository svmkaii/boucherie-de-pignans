"use client";

import { useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowLeft, Check, Loader2 } from "lucide-react";
import { SecurityShell, PinInput, ErrorBanner } from "../_components";
import { setupPin } from "../actions";

type Step = "pin" | "confirm" | "question";

export function SetupPinForm({ next }: { next: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("pin");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function goNext() {
    setError(null);
    if (step === "pin") {
      if (pin.length !== 4) { setError("Saisissez 4 chiffres."); return; }
      setStep("confirm");
      return;
    }
    if (step === "confirm") {
      if (confirmPin.length !== 4) { setError("Confirmez les 4 chiffres."); return; }
      if (pin !== confirmPin) {
        setError("Les deux PIN ne correspondent pas. Recommencez la confirmation.");
        setConfirmPin("");
        return;
      }
      setStep("question");
      return;
    }
  }

  function submit() {
    setError(null);
    if (!question.trim() || question.trim().length < 4) {
      setError("Choisissez une question (4 caractères minimum).");
      return;
    }
    if (!answer.trim() || answer.trim().length < 2) {
      setError("Saisissez une réponse.");
      return;
    }
    startTransition(async () => {
      const res = await setupPin({ pin, confirmPin, question, answer });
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
      eyebrow="Configuration"
      title={
        step === "pin" ? "Choisissez votre" :
        step === "confirm" ? "Confirmez votre" :
        "Question de"
      }
      italicAccent={
        step === "pin" ? "PIN." :
        step === "confirm" ? "PIN." :
        "récupération."
      }
      subtitle={
        step === "pin"
          ? "4 chiffres à mémoriser. Évitez « 0000 », « 1234 » et autres combinaisons trop évidentes."
          : step === "confirm"
            ? "Saisissez le même PIN une seconde fois pour éviter une erreur de frappe."
            : "Une question dont vous seul connaissez la réponse, pour pouvoir réinitialiser votre PIN si vous l'oubliez."
      }
      icon="key"
    >
      <Stepper step={step} />

      {step === "pin" && (
        <form onSubmit={(e) => { e.preventDefault(); goNext(); }} noValidate>
          <PinInput
            value={pin}
            onChange={setPin}
            onComplete={() => setTimeout(goNext, 80)}
            autoFocus
            mask={false}
          />
          {error && <ErrorBanner message={error} />}
          <PrimaryButton disabled={pin.length !== 4} pending={false}>
            Continuer
            <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
          </PrimaryButton>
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
          />
          {error && <ErrorBanner message={error} />}
          <div className="grid grid-cols-[auto_1fr] gap-2 mt-5">
            <SecondaryButton onClick={() => { setError(null); setConfirmPin(""); setStep("pin"); }}>
              <ArrowLeft className="w-4 h-4" strokeWidth={2} />
            </SecondaryButton>
            <PrimaryButton disabled={confirmPin.length !== 4} pending={false} noTopMargin>
              Continuer
              <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
            </PrimaryButton>
          </div>
        </form>
      )}

      {step === "question" && (
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
          <div className="space-y-4">
            <Field
              id="question"
              label="Question secrète"
              value={question}
              onChange={setQuestion}
              placeholder="Ex. Le prénom de mon premier chien ?"
              maxLength={200}
              autoFocus
            />
            <Field
              id="answer"
              label="Votre réponse"
              value={answer}
              onChange={setAnswer}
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
                  Activer le PIN
                </>
              )}
            </PrimaryButton>
          </div>
        </form>
      )}
    </SecurityShell>
  );
}

function Stepper({ step }: { step: Step }) {
  const order: Step[] = ["pin", "confirm", "question"];
  const idx = order.indexOf(step);
  const labels: Record<Step, string> = {
    pin: "Choisir",
    confirm: "Confirmer",
    question: "Récupération",
  };
  return (
    <div className="flex items-center gap-2 mb-5" role="list">
      {order.map((s, i) => {
        const done = i < idx;
        const active = i === idx;
        return (
          <div key={s} role="listitem" className="flex items-center gap-2 flex-1">
            <span
              className="w-6 h-6 rounded-full text-[11px] font-bold tabular flex items-center justify-center shrink-0 transition-colors"
              style={{
                background: done || active ? "var(--color-ink)" : "rgba(28,22,18,0.06)",
                color: done || active ? "var(--color-bone-2)" : "var(--color-stone-warm)",
              }}
            >
              {done ? <Check className="w-3 h-3" strokeWidth={3} /> : i + 1}
            </span>
            <span
              className="text-[11px] font-semibold uppercase truncate"
              style={{
                letterSpacing: "0.12em",
                color: done || active ? "var(--color-ink)" : "var(--color-stone-warm)",
              }}
            >
              {labels[s]}
            </span>
            {i < order.length - 1 && (
              <span className="hairline flex-1 ml-1" aria-hidden="true" />
            )}
          </div>
        );
      })}
    </div>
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
