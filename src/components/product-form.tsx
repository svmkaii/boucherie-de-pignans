"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ScanLine, Trash2, Loader2, Lock, X } from "lucide-react";
import { createProduct, updateProduct, archiveProduct } from "@/app/(app)/catalog/actions";
import type { Product, Category } from "@/lib/types";
import { BarcodeScanner } from "@/components/scanner";
import { useDialog } from "@/components/dialog-provider";

const ICONS = ["🥩", "🍖", "🌭", "🍗", "🐟", "🦐", "🌶️", "🧂", "🍵", "☕", "🍯", "🌹", "🧼", "🌸", "🥛", "🫒", "🫑", "🧈"];
const VAT_RATES = [5.5, 10, 20];
const UNITS: Array<{ id: string; label: string }> = [
  { id: "piece", label: "pièce" },
  { id: "kg", label: "kg" },
];

export function ProductForm({
  product,
  categories,
  canManageProducts = true,
}: {
  product?: Product;
  categories: Category[];
  canManageProducts?: boolean;
}) {
  const router = useRouter();
  const dialog = useDialog();
  const isEditing = Boolean(product);
  const readOnly = !canManageProducts;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [icon, setIcon] = useState(product?.icon || "📦");
  const [vat, setVat] = useState<number>(product?.vat_rate ?? 5.5);
  const [unit, setUnit] = useState<string>(product?.unit ?? "piece");
  const [categoryId, setCategoryId] = useState<string>(product?.category_id ?? "");
  const [barcode, setBarcode] = useState<string>(product?.barcode ?? "");
  const [name, setName] = useState<string>(product?.name ?? "");
  const [scannerOpen, setScannerOpen] = useState(false);

  function handleScanned(code: string) {
    setBarcode(code);
    setScannerOpen(false);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(30);
  }

  async function handleSubmit(formData: FormData) {
    if (readOnly) return;
    setSubmitting(true);
    setError(null);
    formData.set("icon", icon);
    formData.set("vat_rate", String(vat));
    formData.set("unit", unit);
    if (categoryId) formData.set("category_id", categoryId); else formData.delete("category_id");

    const res = isEditing
      ? await updateProduct(product!.id, formData)
      : await createProduct(formData);

    if (res?.error) {
      const formError = typeof res.error === "object" && "_form" in res.error
        ? res.error._form?.[0]
        : undefined;
      setError(formError ?? "Vérifie les champs du formulaire");
      setSubmitting(false);
    }
  }

  async function handleArchive() {
    if (readOnly || !product) return;
    const ok = await dialog.confirm({
      title: "Archiver ce produit ?",
      message: `« ${product.name} » sera retiré du catalogue actif. Tu pourras toujours retrouver les ventes passées qui le concernent.`,
      confirmLabel: "Archiver",
      destructive: true,
    });
    if (!ok) return;
    const res = await archiveProduct(product.id);
    if (res && "error" in res && res.error) {
      await dialog.alert({ title: "Archivage impossible", message: res.error, tone: "error" });
      return;
    }
    router.push("/catalog");
  }

  return (
    <>
    <div className="animate-fade-up pb-8 md:max-w-2xl">
      <div className="flex items-center gap-3 mb-5">
        <Link
          href="/catalog"
          className="w-9 h-9 rounded-xl flex items-center justify-center"
          style={{ background: "rgba(28,22,18,0.06)" }}
        >
          <ChevronLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl font-medium font-display">{readOnly ? "Détails produit" : isEditing ? "Modifier" : "Nouveau produit"}</h1>
          {isEditing && (
            <p className="text-xs" style={{ color: "var(--color-stone-warm)" }}>{product!.name}</p>
          )}
        </div>
      </div>

      {readOnly && (
        <div
          className="mb-4 rounded-2xl p-3 flex items-center gap-3 animate-fade-up"
          style={{ background: "rgba(28,22,18,0.04)" }}
        >
          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: "white" }}>
            <Lock className="w-4 h-4" style={{ color: "var(--color-stone-warm)" }} />
          </div>
          <div className="text-xs leading-snug" style={{ color: "var(--color-stone-warm)" }}>
            Lecture seule — le gérant doit autoriser ton compte pour modifier le catalogue.
          </div>
        </div>
      )}

      <form action={handleSubmit} className="space-y-4">
        <fieldset disabled={readOnly} className="space-y-4 contents">
        <div>
          <Label>Icône</Label>
          <div className="flex gap-2 flex-wrap">
            {ICONS.map(emoji => (
              <button
                key={emoji}
                type="button"
                onClick={() => setIcon(emoji)}
                className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl transition-all"
                style={{
                  background: icon === emoji ? "var(--color-ink)" : "white",
                  boxShadow: icon === emoji ? "0 4px 12px rgba(28,22,18,0.2)" : "0 1px 3px rgba(28,22,18,0.04)",
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Label>Nom du produit</Label>
          <input
            type="text"
            name="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex. Entrecôte de bœuf"
            className="form-input"
            style={inputStyle}
          />
        </div>

        <div>
          <Label>Code-barres / QR</Label>
          <div className="flex gap-2">
            <input
              type="text"
              name="barcode"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Scanner ou saisir le code"
              className="form-input flex-1"
              style={inputStyle}
            />
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="w-12 rounded-xl flex items-center justify-center transition-transform active:scale-95"
              style={{ background: "var(--color-ink)", color: "var(--color-bone-2)" }}
              title="Scanner le code-barres avec la caméra"
            >
              <ScanLine className="w-4 h-4" />
            </button>
          </div>
          <p className="text-[11px] mt-1.5" style={{ color: "var(--color-stone-warm)" }}>
            Scanne le code imprimé sur l'article ou saisis-le à la main.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Prix TTC</Label>
            <div className="relative">
              <input
                type="number"
                name="price_ttc"
                step="0.01"
                required
                defaultValue={product?.price_ttc}
                placeholder="0.00"
                className="form-input pr-8"
                style={inputStyle}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm" style={{ color: "var(--color-stone-warm)" }}>€</span>
            </div>
          </div>
          <div>
            <Label>TVA</Label>
            <div className="flex gap-1.5">
              {VAT_RATES.map(r => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setVat(r)}
                  className="flex-1 py-3 rounded-xl text-xs font-semibold transition-all"
                  style={{
                    background: vat === r ? "var(--color-ink)" : "white",
                    color: vat === r ? "var(--color-bone-2)" : "var(--color-ink)",
                    boxShadow: vat === r ? "none" : "0 1px 3px rgba(28,22,18,0.04)",
                  }}
                >
                  {r}%
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <Label>Catégorie</Label>
          <div className="grid grid-cols-2 gap-2">
            {categories.map(c => {
              const active = categoryId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategoryId(active ? "" : c.id)}
                  className="py-3 rounded-xl text-sm font-medium flex items-center gap-2 px-3 transition-all"
                  style={{
                    background: active ? "var(--color-ink)" : "white",
                    color: active ? "var(--color-bone-2)" : "var(--color-ink)",
                    boxShadow: active ? "none" : "0 1px 3px rgba(28,22,18,0.04)",
                  }}
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: c.color }} />
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field name="stock" label="Stock" type="number" defaultValue={product?.stock} placeholder="0" />
          <div>
            <Label>Unité</Label>
            <div className="flex gap-1.5">
              {UNITS.map(u => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUnit(u.id)}
                  className="flex-1 py-3 rounded-xl text-xs font-semibold capitalize transition-all"
                  style={{
                    background: unit === u.id ? "var(--color-ink)" : "white",
                    color: unit === u.id ? "var(--color-bone-2)" : "var(--color-ink)",
                    boxShadow: unit === u.id ? "none" : "0 1px 3px rgba(28,22,18,0.04)",
                  }}
                >
                  {u.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="rounded-xl px-4 py-3 text-sm" style={{ background: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)" }}>
            {error}
          </div>
        )}

        {!readOnly && (
          <div className="space-y-2 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-4 rounded-2xl font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-60"
              style={{ background: "var(--color-ink)", color: "var(--color-bone-2)", boxShadow: "0 15px 35px -10px rgba(28,22,18,0.4)" }}
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {isEditing ? "Enregistrer" : "Ajouter au catalogue"}
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={handleArchive}
                className="w-full py-3 rounded-xl text-sm font-medium flex items-center justify-center gap-2"
                style={{ background: "white", color: "var(--color-oxblood)", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
              >
                <Trash2 className="w-4 h-4" /> Archiver le produit
              </button>
            )}
          </div>
        )}
        </fieldset>
      </form>
    </div>

    {scannerOpen && (
      <div
        className="fixed inset-0 z-50 flex flex-col"
        style={{ background: "rgba(28,22,18,0.92)", backdropFilter: "blur(8px)" }}
      >
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <div>
            <div className="text-base font-medium font-display" style={{ color: "var(--color-bone-2)" }}>
              Scanner le code-barres
            </div>
            <div className="text-xs mt-0.5" style={{ color: "rgba(245,239,227,0.6)" }}>
              Vise le code imprimé sur l'article
            </div>
          </div>
          <button
            type="button"
            onClick={() => setScannerOpen(false)}
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{ background: "rgba(245,239,227,0.1)", color: "var(--color-bone-2)" }}
            aria-label="Fermer le scanner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 px-5 pb-5 flex items-center">
          <div className="w-full">
            <BarcodeScanner onDetected={handleScanned} />
          </div>
        </div>
      </div>
    )}
    </>
  );
}

const inputStyle: React.CSSProperties = {
  background: "white",
  border: "1px solid rgba(28,22,18,0.08)",
  borderRadius: "12px",
  padding: "12px 14px",
  fontSize: "15px",
  outline: "none",
  width: "100%",
};

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[10px] font-semibold uppercase mb-1.5" style={{ color: "var(--color-stone-warm)", letterSpacing: "0.15em" }}>
      {children}
    </div>
  );
}

function Field({
  name, label, type = "text", required, defaultValue, placeholder,
}: {
  name: string; label: string; type?: string; required?: boolean;
  defaultValue?: string | number | null; placeholder?: string;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <input
        type={type}
        name={name}
        required={required}
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder}
        step={type === "number" ? "any" : undefined}
        className="form-input"
        style={inputStyle}
      />
    </div>
  );
}
