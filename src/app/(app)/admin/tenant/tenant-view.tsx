"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, Building2, Loader2, CheckCircle2 } from "lucide-react";
import type { Tenant } from "@/lib/types";
import { updateTenant } from "./actions";

type FieldErrors = Partial<Record<keyof Tenant, string[] | undefined>>;

export function TenantView({ tenant }: { tenant: Tenant }) {
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [globalError, setGlobalError] = useState<string | null>(null);

  async function handleSubmit(formData: FormData) {
    setSaving(true);
    setErrors({});
    setGlobalError(null);
    const res = await updateTenant(formData);
    if (res && "error" in res && res.error) {
      if (typeof res.error === "string") setGlobalError(res.error);
      else setErrors(res.error as FieldErrors);
      setSaving(false);
      return;
    }
    setSaving(false);
    setSavedAt(Date.now());
  }

  return (
    <div className="animate-fade-up md:max-w-3xl">
      <header className="mb-7 md:mb-10 flex items-center gap-3">
        <Link
          href="/admin/users"
          className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center"
          style={{ background: "rgba(28,22,18,0.06)" }}
        >
          <ChevronLeft className="w-4 h-4" />
        </Link>
        <div>
          <div className="eyebrow mb-2">Mentions légales</div>
          <h1 className="text-3xl md:text-5xl font-display leading-none" style={{ letterSpacing: "-0.025em" }}>
            Mon entreprise
          </h1>
          <p className="mt-3 text-sm md:text-base" style={{ color: "var(--color-stone)" }}>
            Informations imprimées sur les tickets de caisse.
          </p>
        </div>
      </header>

      <form action={handleSubmit} className="space-y-4">
        <Section title="Identité">
          <Field
            name="raison_sociale"
            label="Raison sociale"
            required
            defaultValue={tenant.raison_sociale}
            error={errors.raison_sociale?.[0]}
          />
          <Field
            name="forme_juridique"
            label="Forme juridique"
            placeholder="SARL, EI, EURL, SAS…"
            defaultValue={tenant.forme_juridique ?? ""}
            error={errors.forme_juridique?.[0]}
          />
        </Section>

        <Section title="Adresse">
          <Field
            name="adresse_ligne1"
            label="Adresse"
            placeholder="12 rue de la Mairie"
            defaultValue={tenant.adresse_ligne1 ?? ""}
            error={errors.adresse_ligne1?.[0]}
          />
          <Field
            name="adresse_ligne2"
            label="Complément"
            placeholder="(facultatif)"
            defaultValue={tenant.adresse_ligne2 ?? ""}
            error={errors.adresse_ligne2?.[0]}
          />
          <div className="grid grid-cols-3 gap-2">
            <Field
              name="code_postal"
              label="Code postal"
              defaultValue={tenant.code_postal ?? ""}
              error={errors.code_postal?.[0]}
            />
            <div className="col-span-2">
              <Field
                name="ville"
                label="Ville"
                defaultValue={tenant.ville ?? ""}
                error={errors.ville?.[0]}
              />
            </div>
          </div>
          <Field
            name="pays"
            label="Pays"
            required
            defaultValue={tenant.pays}
            error={errors.pays?.[0]}
          />
        </Section>

        <Section title="Identifiants fiscaux">
          <Field
            name="siret"
            label="SIRET"
            placeholder="14 chiffres"
            defaultValue={tenant.siret ?? ""}
            error={errors.siret?.[0]}
          />
          <Field
            name="tva_intra"
            label="TVA intracommunautaire"
            placeholder="FR12345678901"
            defaultValue={tenant.tva_intra ?? ""}
            error={errors.tva_intra?.[0]}
          />
          <Field
            name="ape_naf"
            label="Code APE/NAF"
            placeholder="4722Z"
            defaultValue={tenant.ape_naf ?? ""}
            error={errors.ape_naf?.[0]}
          />
        </Section>

        <Section title="Contact">
          <Field
            name="email"
            label="Email"
            type="email"
            defaultValue={tenant.email ?? ""}
            error={errors.email?.[0]}
          />
          <Field
            name="telephone"
            label="Téléphone"
            defaultValue={tenant.telephone ?? ""}
            error={errors.telephone?.[0]}
          />
        </Section>

        {globalError && (
          <div
            className="rounded-xl px-4 py-3 text-sm"
            style={{ background: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)" }}
          >
            {globalError}
          </div>
        )}

        <div className="flex items-center gap-3 sticky bottom-24 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="flex-1 py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
            style={{ background: "var(--color-ink)", color: "var(--color-bone-2)" }}
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Enregistrer
          </button>
          {savedAt && !saving && (
            <span
              className="text-xs flex items-center gap-1"
              style={{ color: "var(--color-olive)" }}
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Enregistré
            </span>
          )}
        </div>
      </form>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      className="rounded-2xl p-4 space-y-3"
      style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
    >
      <div
        className="text-[10px] font-semibold uppercase"
        style={{ color: "var(--color-stone-warm)", letterSpacing: "0.15em" }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

function Field({
  name, label, type = "text", required, placeholder, defaultValue, error,
}: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  error?: string;
}) {
  return (
    <div>
      <div
        className="text-[10px] font-semibold uppercase mb-1.5"
        style={{ color: "var(--color-stone-warm)", letterSpacing: "0.15em" }}
      >
        {label}
        {required && <span style={{ color: "var(--color-oxblood)" }}> *</span>}
      </div>
      <input
        type={type}
        name={name}
        required={required}
        placeholder={placeholder}
        defaultValue={defaultValue}
        className="w-full rounded-xl border"
        style={{
          background: "var(--color-bone)",
          borderColor: error ? "var(--color-oxblood)" : "rgba(28,22,18,0.08)",
          padding: "12px 14px",
          fontSize: "15px",
          outline: "none",
        }}
      />
      {error && (
        <div className="text-xs mt-1" style={{ color: "var(--color-oxblood)" }}>
          {error}
        </div>
      )}
    </div>
  );
}
