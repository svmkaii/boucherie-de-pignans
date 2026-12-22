"use client";

import type { Route } from "next";
import { Suspense, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  ArrowRight, ArrowLeft, Beef, Check, Eye, EyeOff,
  Info, Loader2, Lock, Mail, ShieldAlert, ShieldCheck,
} from "lucide-react";
import { requestPasswordReset } from "./actions";

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginPageShell />}>
      <LoginPageContent />
    </Suspense>
  );
}

function LoginPageContent() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const redirectTo: Route = next?.startsWith("/") ? (next as Route) : "/";

  // Vue : "signin" (formulaire login standard) | "forgot" (demander un lien de reset)
  const [view, setView] = useState<"signin" | "forgot">("signin");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError("Identifiants invalides");
      setLoading(false);
      return;
    }
    router.push(redirectTo);
    router.refresh();
  };

  if (view === "forgot") {
    return (
      <LoginPageShell altHeader>
        <ForgotPasswordPanel
          initialEmail={email}
          onBack={() => setView("signin")}
        />
      </LoginPageShell>
    );
  }

  return (
    <LoginPageShell>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Field
          id="email"
          label="Email"
          type="email"
          icon={<Mail className="w-[18px] h-[18px]" strokeWidth={1.75} />}
          value={email}
          onChange={setEmail}
          autoComplete="username"
          placeholder="personnel@example.org"
        />

        <Field
          id="password"
          label="Mot de passe"
          type={showPassword ? "text" : "password"}
          icon={<Lock className="w-[18px] h-[18px]" strokeWidth={1.75} />}
          value={password}
          onChange={setPassword}
          autoComplete="current-password"
          placeholder="••••••••"
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-[rgba(28,22,18,0.05)]"
              style={{ color: "var(--color-stone-warm)" }}
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              tabIndex={-1}
            >
              {showPassword ? (
                <EyeOff className="w-[18px] h-[18px]" strokeWidth={1.75} />
              ) : (
                <Eye className="w-[18px] h-[18px]" strokeWidth={1.75} />
              )}
            </button>
          }
        />

        {error && (
          <div
            className="flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13.5px] animate-fade-in"
            style={{
              background: "rgba(150,43,48,0.08)",
              color: "var(--color-oxblood-deep)",
              boxShadow: "inset 0 0 0 0.5px rgba(150,43,48,0.18)",
            }}
            role="alert"
          >
            <ShieldAlert className="w-4 h-4 flex-shrink-0 mt-px" strokeWidth={2} />
            <span className="leading-snug">{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || !email || !password}
          className="w-full h-[54px] rounded-2xl font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.985] disabled:opacity-50 disabled:cursor-not-allowed text-[15px] mt-1"
          style={{
            background: "var(--color-ink)",
            color: "var(--color-bone-2)",
            boxShadow: "var(--shadow-ink-cta)",
            letterSpacing: "-0.005em",
          }}
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Connexion…
            </>
          ) : (
            <>
              Se connecter
              <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
            </>
          )}
        </button>

        <div className="flex items-center justify-center pt-1">
          <button
            type="button"
            onClick={() => { setError(null); setView("forgot"); }}
            className="text-[12.5px] font-semibold transition-colors hover:underline"
            style={{ color: "var(--color-stone)" }}
          >
            Mot de passe oublié ?
          </button>
        </div>
      </form>

      <div className="mt-7 flex items-center gap-3">
        <div className="hairline flex-1" />
        <span className="eyebrow text-[10px]" style={{ letterSpacing: "0.22em" }}>
          Aide
        </span>
        <div className="hairline flex-1" />
      </div>

      {/* Bandeau d'explication : seul le gérant peut s'auto-réinitialiser. */}
      <div
        className="mt-4 rounded-2xl px-4 py-3 flex items-start gap-3"
        style={{
          background: "rgba(28,22,18,0.04)",
          boxShadow: "inset 0 0 0 1px rgba(28,22,18,0.06)",
        }}
      >
        <span
          className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-px"
          style={{ background: "rgba(184,115,51,0.14)", color: "var(--color-copper)" }}
          aria-hidden="true"
        >
          <Info className="w-3.5 h-3.5" strokeWidth={2.2} />
        </span>
        <div className="text-[12.5px] leading-relaxed" style={{ color: "var(--color-stone)" }}>
          <strong style={{ color: "var(--color-ink)" }}>Caissiers&nbsp;:</strong> contactez votre gérant
          pour réinitialiser votre mot de passe.<br />
          <strong style={{ color: "var(--color-ink)" }}>Gérants&nbsp;:</strong> utilisez le lien
          «&nbsp;Mot de passe oublié&nbsp;» ci-dessus pour recevoir un email de réinitialisation.
        </div>
      </div>
    </LoginPageShell>
  );
}

/* ============================================================================
   Panneau "mot de passe oublié" — gérants uniquement (filtré côté serveur).
   ============================================================================ */
function ForgotPasswordPanel({
  initialEmail, onBack,
}: {
  initialEmail: string;
  onBack: () => void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim()) {
      setError("Saisissez votre email.");
      return;
    }
    startTransition(async () => {
      const res = await requestPasswordReset(email);
      if ("error" in res) {
        setError(res.error);
        return;
      }
      // Succès neutre — vrai ou faux, on affiche le même message
      // pour ne pas révéler quels emails sont gérants.
      setSent(true);
    });
  }

  if (sent) {
    return (
      <div className="animate-fade-in">
        <div
          className="rounded-2xl p-5 mb-5 flex items-start gap-3"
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
          <div className="text-[13.5px] leading-relaxed">
            <div className="font-semibold mb-0.5" style={{ color: "var(--color-ink)" }}>Vérifiez votre messagerie</div>
            <div style={{ color: "var(--color-stone)" }}>
              Si <span className="font-semibold" style={{ color: "var(--color-ink)" }}>{email}</span> correspond à un compte gérant actif,
              un email avec un lien de réinitialisation vous sera envoyé dans les prochaines minutes.
            </div>
          </div>
        </div>

        <div
          className="rounded-2xl px-4 py-3 mb-4 flex items-start gap-3"
          style={{
            background: "rgba(28,22,18,0.04)",
            boxShadow: "inset 0 0 0 1px rgba(28,22,18,0.06)",
          }}
        >
          <ShieldCheck
            className="w-4 h-4 shrink-0 mt-0.5"
            strokeWidth={2}
            style={{ color: "var(--color-stone-warm)" }}
            aria-hidden="true"
          />
          <p className="text-[11.5px] leading-relaxed" style={{ color: "var(--color-stone-warm)" }}>
            Le lien expire après une heure. Pensez à vérifier le dossier «&nbsp;spam&nbsp;» si vous ne le voyez pas arriver.
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="w-full h-[54px] rounded-2xl font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.985] text-[15px]"
          style={{
            background: "white",
            color: "var(--color-ink)",
            boxShadow: "inset 0 0 0 1px rgba(28,22,18,0.10), 0 1px 3px rgba(28,22,18,0.04)",
          }}
        >
          <ArrowLeft className="w-[17px] h-[17px]" strokeWidth={2} />
          Retour à la connexion
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 animate-fade-in" noValidate>
      <Field
        id="forgot-email"
        label="Email du compte gérant"
        type="email"
        icon={<Mail className="w-[18px] h-[18px]" strokeWidth={1.75} />}
        value={email}
        onChange={setEmail}
        autoComplete="username"
        placeholder="personnel@example.org"
      />

      {/* Mention claire : réservé aux gérants */}
      <div
        className="rounded-2xl px-4 py-3 flex items-start gap-3"
        style={{
          background: "rgba(184,115,51,0.06)",
          boxShadow: "inset 0 0 0 1px rgba(184,115,51,0.20)",
        }}
      >
        <span
          className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 mt-px"
          style={{ background: "rgba(184,115,51,0.14)", color: "var(--color-copper)" }}
          aria-hidden="true"
        >
          <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2.2} />
        </span>
        <div className="text-[12.5px] leading-relaxed" style={{ color: "var(--color-stone)" }}>
          La réinitialisation par email est <strong style={{ color: "var(--color-ink)" }}>réservée aux gérants</strong>.
          Si vous êtes caissier, contactez directement votre gérant.
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13.5px] animate-fade-in"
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
        disabled={pending || !email}
        className="w-full h-[54px] rounded-2xl font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.985] disabled:opacity-50 disabled:cursor-not-allowed text-[15px] mt-1"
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
            Envoi en cours…
          </>
        ) : (
          <>
            Envoyer le lien
            <ArrowRight className="w-[17px] h-[17px]" strokeWidth={2} />
          </>
        )}
      </button>

      <button
        type="button"
        onClick={onBack}
        disabled={pending}
        className="w-full flex items-center justify-center gap-1.5 text-[12.5px] font-semibold pt-1 transition-colors hover:underline disabled:opacity-50"
        style={{ color: "var(--color-stone)" }}
      >
        <ArrowLeft className="w-3.5 h-3.5" strokeWidth={2} />
        Retour à la connexion
      </button>
    </form>
  );
}

type FieldProps = {
  id: string;
  label: string;
  type: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  placeholder?: string;
  icon: React.ReactNode;
  trailing?: React.ReactNode;
};

function Field({ id, label, type, value, onChange, autoComplete, placeholder, icon, trailing }: FieldProps) {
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
        <span
          className="absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: "var(--color-stone-warm)" }}
        >
          {icon}
        </span>
        <input
          id={id}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required
          className="input"
          style={{
            paddingLeft: "44px",
            paddingRight: trailing ? "48px" : "16px",
          }}
        />
        {trailing}
      </div>
    </div>
  );
}

function LoginPageShell({
  children,
  altHeader = false,
}: {
  children?: React.ReactNode;
  altHeader?: boolean;
}) {
  return (
    <div
      className="min-h-screen w-full flex flex-col md:flex-row"
      style={{ background: "var(--color-bone)" }}
    >
      {/* === Brand panel — masquée sur mobile, demi-écran sur desktop === */}
      <aside
        className="hidden md:flex md:w-[44%] lg:w-[48%] relative overflow-hidden mesh-warm"
        aria-hidden="true"
      >
        <div className="absolute inset-0 paper-grain opacity-60" />

        {/* Ornement serif — bord supérieur */}
        <div className="absolute top-10 left-12 right-12 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{
                background: "rgba(255,253,248,0.14)",
                boxShadow: "inset 0 0.5px 0 rgba(255,255,255,0.25)",
                color: "var(--color-bone-2)",
              }}
            >
              <Beef className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <span
              className="text-[11.5px] font-bold uppercase"
              style={{ color: "rgba(245,239,227,0.85)", letterSpacing: "0.22em" }}
            >
              Noqta · POS
            </span>
          </div>
          <span
            className="text-[10.5px] font-semibold uppercase tabular"
            style={{ color: "rgba(245,239,227,0.55)", letterSpacing: "0.18em" }}
          >
            v1.0
          </span>
        </div>

        {/* Bloc central : tagline + accent serif italic */}
        <div className="relative z-10 flex flex-col justify-center px-12 lg:px-16 w-full">
          <p
            className="text-[11px] font-bold uppercase mb-5"
            style={{ color: "rgba(224,169,95,0.95)", letterSpacing: "0.24em" }}
          >
            Boucherie · Pignans
          </p>
          <h2
            className="display text-[44px] lg:text-[54px] leading-[1.02] mb-5"
            style={{ color: "var(--color-bone)" }}
          >
            La caisse,{" "}
            <span className="display-italic" style={{ color: "var(--color-amber)" }}>
              au cordeau.
            </span>
          </h2>
          <p
            className="text-[14.5px] leading-relaxed max-w-[36ch]"
            style={{ color: "rgba(245,239,227,0.72)" }}
          >
            Vente, balance, ticket, encaissement SumUp et conformité NF525 — tout depuis votre comptoir.
          </p>
        </div>

        {/* Footer panneau */}
        <div className="absolute bottom-10 left-12 right-12 flex items-center justify-between">
          <span
            className="text-[10.5px] uppercase font-semibold"
            style={{ color: "rgba(245,239,227,0.45)", letterSpacing: "0.2em" }}
          >
            Conforme NF525
          </span>
          <span
            className="text-[10.5px] uppercase font-semibold tabular"
            style={{ color: "rgba(245,239,227,0.45)", letterSpacing: "0.18em" }}
          >
            © {new Date().getFullYear()}
          </span>
        </div>
      </aside>

      {/* === Form panel === */}
      <main className="flex-1 flex items-center justify-center px-6 py-10 md:py-12">
        <div className="w-full max-w-[400px] animate-fade-up">
          {/* Mark mobile uniquement */}
          <div className="md:hidden flex items-center gap-3 mb-10">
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
                Boucherie de Pignans
              </span>
            </div>
          </div>

          {/* Header form */}
          <div className="mb-8">
            <p className="eyebrow mb-3">{altHeader ? "Récupération" : "Connexion"}</p>
            {altHeader ? (
              <>
                <h1 className="display text-[32px] md:text-[36px] leading-[1.05] mb-2">
                  Mot de passe{" "}
                  <span className="display-italic" style={{ color: "var(--color-oxblood)" }}>
                    oublié ?
                  </span>
                </h1>
                <p
                  className="text-[14px] leading-relaxed"
                  style={{ color: "var(--color-stone-warm)" }}
                >
                  Saisissez l&apos;email de votre compte gérant. Vous recevrez un lien de réinitialisation par email.
                </p>
              </>
            ) : (
              <>
                <h1 className="display text-[34px] md:text-[38px] leading-[1.05] mb-2">
                  Bon retour,{" "}
                  <span className="display-italic" style={{ color: "var(--color-oxblood)" }}>
                    gérant.
                  </span>
                </h1>
                <p
                  className="text-[14px] leading-relaxed"
                  style={{ color: "var(--color-stone-warm)" }}
                >
                  Entrez vos identifiants pour accéder à la caisse.
                </p>
              </>
            )}
          </div>

          {children}
        </div>
      </main>
    </div>
  );
}
