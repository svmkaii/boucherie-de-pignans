"use client";

import { useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  ArrowLeft, ArrowRight, Beef, Check, Eye, EyeOff,
  Loader2, Lock, ShieldAlert,
} from "lucide-react";

export function ResetPasswordForm() {
  const router = useRouter();
  const supabase = createClient();
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pwd.length < 8) {
      setError("Le mot de passe doit faire au moins 8 caractères.");
      return;
    }
    if (pwd !== pwd2) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setPending(true);
    const { error: updErr } = await supabase.auth.updateUser({ password: pwd });
    if (updErr) {
      setPending(false);
      setError(updErr.message || "Impossible de mettre à jour le mot de passe.");
      return;
    }
    // Sign-out volontaire : on force un re-login propre avec le nouveau
    // mot de passe — évite que la session de récupération continue à
    // rouler avec des privilèges flous.
    await supabase.auth.signOut();
    setPending(false);
    setDone(true);
    setTimeout(() => {
      router.replace("/login" as Route);
      router.refresh();
    }, 1600);
  }

  if (done) {
    return (
      <Shell title="Mot de passe" italic="enregistré." subtitle="Reconnectez-vous avec votre nouveau mot de passe.">
        <div
          className="rounded-2xl p-4 flex items-center gap-3"
          style={{
            background: "linear-gradient(135deg, rgba(85,107,47,0.12) 0%, rgba(85,107,47,0.06) 100%)",
            color: "var(--color-olive)",
            boxShadow: "inset 0 0 0 1px rgba(85,107,47,0.22)",
          }}
        >
          <span
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "var(--color-olive)", color: "white" }}
          >
            <Check className="w-4 h-4" strokeWidth={2.6} />
          </span>
          <span className="text-[13.5px] font-semibold">Redirection vers la connexion…</span>
        </div>
      </Shell>
    );
  }

  return (
    <Shell
      title="Nouveau"
      italic="mot de passe."
      subtitle="Choisissez un mot de passe d'au moins 8 caractères."
    >
      <form onSubmit={submit} noValidate>
        <Field
          id="pwd"
          label="Nouveau mot de passe"
          value={pwd}
          onChange={setPwd}
          type={showPwd ? "text" : "password"}
          autoFocus
          autoComplete="new-password"
          trailing={
            <button
              type="button"
              onClick={() => setShowPwd(v => !v)}
              tabIndex={-1}
              aria-label={showPwd ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-[rgba(28,22,18,0.05)]"
              style={{ color: "var(--color-stone-warm)" }}
            >
              {showPwd ? <EyeOff className="w-[18px] h-[18px]" strokeWidth={1.75} /> : <Eye className="w-[18px] h-[18px]" strokeWidth={1.75} />}
            </button>
          }
        />
        <div className="h-3" />
        <Field
          id="pwd2"
          label="Confirmation"
          value={pwd2}
          onChange={setPwd2}
          type={showPwd ? "text" : "password"}
          autoComplete="new-password"
        />

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13.5px] mt-4"
            style={{
              background: "rgba(150,43,48,0.08)",
              color: "var(--color-oxblood-deep)",
              boxShadow: "inset 0 0 0 0.5px rgba(150,43,48,0.18)",
            }}
          >
            <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-px" strokeWidth={2} />
            <span className="leading-snug">{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={pending || pwd.length === 0 || pwd2.length === 0}
          className="w-full h-[54px] rounded-2xl font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.985] disabled:opacity-50 disabled:cursor-not-allowed text-[15px] mt-5"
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
              Enregistrement…
            </>
          ) : (
            <>
              Enregistrer
              <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
            </>
          )}
        </button>
      </form>
    </Shell>
  );
}

export function InvalidLinkPanel() {
  return (
    <Shell
      title="Lien"
      italic="invalide ou expiré."
      subtitle="Le lien de réinitialisation n'est plus valide. Demandez un nouveau lien depuis la page de connexion."
    >
      <Link
        href={"/login" as Route}
        className="w-full h-[54px] rounded-2xl font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.985] text-[15px]"
        style={{
          background: "var(--color-ink)",
          color: "var(--color-bone-2)",
          boxShadow: "var(--shadow-ink-cta)",
          letterSpacing: "-0.005em",
        }}
      >
        <ArrowLeft className="w-[17px] h-[17px]" strokeWidth={2} />
        Retour à la connexion
      </Link>
    </Shell>
  );
}

function Shell({
  title, italic, subtitle, children,
}: {
  title?: string;
  italic?: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="min-h-screen w-full flex items-center justify-center px-6 py-10"
      style={{ background: "var(--color-bone)", minHeight: "100dvh" }}
    >
      <div className="w-full max-w-[420px] animate-fade-up">
        <div className="flex items-center gap-3 mb-10">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              background: "var(--color-ink)",
              color: "var(--color-bone-2)",
              boxShadow: "var(--shadow-raised)",
            }}
          >
            <Beef className="w-[22px] h-[22px]" strokeWidth={1.75} />
          </div>
          <div className="flex flex-col leading-tight">
            <span
              className="text-[10.5px] font-bold uppercase"
              style={{ color: "var(--color-stone-warm)", letterSpacing: "0.22em" }}
            >
              Noqta · POS
            </span>
            <span className="display text-[19px]" style={{ color: "var(--color-ink)" }}>
              Réinitialisation
            </span>
          </div>
        </div>

        {(title || italic) && (
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              <span
                className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: "rgba(184,115,51,0.14)", color: "var(--color-copper)" }}
              >
                <Lock className="w-3.5 h-3.5" strokeWidth={2.2} />
              </span>
              <p className="eyebrow">Mot de passe</p>
            </div>
            <h1 className="display text-[30px] md:text-[34px] leading-[1.05] mb-2">
              {title}
              {italic && (
                <>
                  {" "}
                  <span className="display-italic" style={{ color: "var(--color-oxblood)" }}>
                    {italic}
                  </span>
                </>
              )}
            </h1>
            {subtitle && (
              <p className="text-[14px] leading-relaxed" style={{ color: "var(--color-stone-warm)" }}>
                {subtitle}
              </p>
            )}
          </div>
        )}

        {children}
      </div>
    </div>
  );
}

function Field({
  id, label, value, onChange, type, autoFocus, autoComplete, trailing,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type: string;
  autoFocus?: boolean;
  autoComplete?: string;
  trailing?: React.ReactNode;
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
      <div className="relative">
        <span className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--color-stone-warm)" }}>
          <Lock className="w-[18px] h-[18px]" strokeWidth={1.75} />
        </span>
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          required
          className="input"
          style={{ paddingLeft: "44px", paddingRight: trailing ? "48px" : "16px" }}
        />
        {trailing}
      </div>
    </div>
  );
}
