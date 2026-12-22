"use client";

import { useEffect, useRef, useState } from "react";
import { Beef, KeyRound, ShieldCheck } from "lucide-react";

/**
 * Coque visuelle commune des écrans /security/pin/*.
 * Reprend la sobriété du LoginPageShell sans le panneau brand desktop
 * (les écrans PIN sont fonctionnels, on garde l'écran centré et focus).
 */
export function SecurityShell({
  eyebrow,
  title,
  italicAccent,
  subtitle,
  children,
  footer,
  icon = "key",
}: {
  eyebrow: string;
  title: string;
  italicAccent?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  icon?: "key" | "shield";
}) {
  const Icon = icon === "shield" ? ShieldCheck : KeyRound;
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
            aria-hidden="true"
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
              Sécurité gérant
            </span>
          </div>
        </div>

        <div className="mb-7">
          <div className="flex items-center gap-2 mb-3">
            <span
              className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: "rgba(184,115,51,0.14)", color: "var(--color-copper)" }}
              aria-hidden="true"
            >
              <Icon className="w-3.5 h-3.5" strokeWidth={2.2} />
            </span>
            <p className="eyebrow">{eyebrow}</p>
          </div>
          <h1 className="display text-[30px] md:text-[34px] leading-[1.05] mb-2">
            {title}
            {italicAccent && (
              <>
                {" "}
                <span className="display-italic" style={{ color: "var(--color-oxblood)" }}>
                  {italicAccent}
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

        {children}

        {footer && <div className="mt-7">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * Saisie PIN à 4 cases — auto-focus, navigation entre cases,
 * collage du PIN entier supporté, masquage en dots.
 *
 * Props :
 *  - value      : string actuel (≤ 4 chiffres)
 *  - onChange   : appelé à chaque changement
 *  - onComplete : appelé quand la 4e case est remplie (auto-submit possible)
 *  - autoFocus  : focus la 1ère case au mount
 *  - mask       : true → affiche des `•` au lieu des chiffres (pour PIN secret)
 *  - ariaLabel  : libellé accessible global (sinon "PIN à 4 chiffres")
 */
export function PinInput({
  value,
  onChange,
  onComplete,
  autoFocus = false,
  mask = true,
  disabled = false,
  ariaLabel = "PIN à 4 chiffres",
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  autoFocus?: boolean;
  mask?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([null, null, null, null]);
  const [focused, setFocused] = useState<number | null>(null);

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);

  const digits = value.split("").slice(0, 4);
  while (digits.length < 4) digits.push("");

  function setDigit(i: number, ch: string) {
    const cleaned = ch.replace(/\D/g, "").slice(0, 1);
    const next = digits.slice();
    next[i] = cleaned;
    const joined = next.join("").slice(0, 4);
    onChange(joined);

    if (cleaned && i < 3) {
      refs.current[i + 1]?.focus();
    }
    if (cleaned && i === 3 && joined.length === 4 && onComplete) {
      onComplete(joined);
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>, startIdx: number) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 4 - startIdx);
    if (!pasted) return;
    e.preventDefault();
    const next = digits.slice();
    for (let k = 0; k < pasted.length; k++) next[startIdx + k] = pasted[k];
    const joined = next.join("").slice(0, 4);
    onChange(joined);
    const focusIdx = Math.min(startIdx + pasted.length, 3);
    refs.current[focusIdx]?.focus();
    if (joined.length === 4 && onComplete) onComplete(joined);
  }

  return (
    <div
      className="grid grid-cols-4 gap-2.5 md:gap-3"
      role="group"
      aria-label={ariaLabel}
    >
      {[0, 1, 2, 3].map((i) => {
        const ch = digits[i];
        const isFilled = !!ch;
        const isActive = focused === i;
        return (
          <input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            type={mask ? "password" : "text"}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            maxLength={1}
            value={ch}
            disabled={disabled}
            aria-label={`Chiffre ${i + 1} du PIN`}
            onChange={(e) => setDigit(i, e.target.value)}
            onPaste={(e) => handlePaste(e, i)}
            onKeyDown={(e) => {
              if (e.key === "Backspace") {
                if (!digits[i] && i > 0) {
                  e.preventDefault();
                  const next = digits.slice();
                  next[i - 1] = "";
                  onChange(next.join(""));
                  refs.current[i - 1]?.focus();
                }
              } else if (e.key === "ArrowLeft" && i > 0) {
                refs.current[i - 1]?.focus();
              } else if (e.key === "ArrowRight" && i < 3) {
                refs.current[i + 1]?.focus();
              }
            }}
            onFocus={(e) => { setFocused(i); e.target.select(); }}
            onBlur={() => setFocused(null)}
            className="
              h-16 md:h-[68px] text-center font-display text-3xl md:text-[34px] tabular
              rounded-2xl outline-none transition-all
              disabled:opacity-50 disabled:cursor-not-allowed
            "
            style={{
              background: "white",
              color: "var(--color-ink)",
              letterSpacing: 0,
              fontWeight: 400,
              boxShadow: isActive
                ? "0 0 0 2px var(--color-ink), 0 1px 3px rgba(28,22,18,0.08)"
                : isFilled
                  ? "inset 0 0 0 1px rgba(28,22,18,0.18), 0 1px 3px rgba(28,22,18,0.04)"
                  : "inset 0 0 0 1px rgba(28,22,18,0.10), 0 1px 3px rgba(28,22,18,0.04)",
            }}
          />
        );
      })}
    </div>
  );
}

/**
 * Bandeau d'erreur cohérent avec le style du LoginPage.
 */
export function ErrorBanner({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[13.5px] animate-fade-in mt-4"
      style={{
        background: "rgba(150,43,48,0.08)",
        color: "var(--color-oxblood-deep)",
        boxShadow: "inset 0 0 0 0.5px rgba(150,43,48,0.18)",
      }}
    >
      <span className="leading-snug">{message}</span>
    </div>
  );
}
