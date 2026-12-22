"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  PackageX,
  PackageMinus,
  Plus,
  Check,
  Loader2,
  Pencil,
} from "lucide-react";
import type { Product, ProductUnit } from "@/lib/types";
import { addStock } from "./actions";
import { LOW_STOCK_THRESHOLD } from "@/lib/stock";

type Variant = "out" | "low";

const VARIANT_STYLE: Record<Variant, {
  bg: string;
  border: string;
  iconBg: string;
  iconColor: string;
  titleColor: string;
  subColor: string;
  Icon: typeof PackageX;
  anchor: string;
}> = {
  out: {
    bg: "rgba(150,43,48,0.06)",
    border: "rgba(150,43,48,0.22)",
    iconBg: "rgba(150,43,48,0.14)",
    iconColor: "var(--color-oxblood)",
    titleColor: "var(--color-oxblood)",
    subColor: "#7a2226",
    Icon: PackageX,
    anchor: "stock-out",
  },
  low: {
    bg: "rgba(184,115,51,0.06)",
    border: "rgba(184,115,51,0.25)",
    iconBg: "rgba(184,115,51,0.15)",
    iconColor: "#8a5320",
    titleColor: "#6b3f17",
    subColor: "#8a5320",
    Icon: PackageMinus,
    anchor: "stock-low",
  },
};

function presetsFor(unit: ProductUnit): number[] {
  if (unit === "g" || unit === "ml") return [100, 500, 1000];
  return [1, 5, 10];
}

function unitLabel(unit: ProductUnit): string {
  switch (unit) {
    case "kg": return "kg";
    case "g": return "g";
    case "l": return "L";
    case "ml": return "ml";
    default: return "u";
  }
}

function formatQty(n: number, unit: ProductUnit): string {
  const rounded = Number.isInteger(n) ? n.toString() : n.toFixed(unit === "kg" || unit === "l" ? 2 : 0);
  return `${rounded} ${unitLabel(unit)}`;
}

export function StockBanner({
  variant,
  products,
}: {
  variant: Variant;
  products: Product[];
}) {
  const style = VARIANT_STYLE[variant];
  const Icon = style.Icon;

  // Auto-ouvre si on arrive depuis une notif (URL #stock-out ou #stock-low)
  const [open, setOpen] = useState(false);
  const sectionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash === `#${style.anchor}`) {
      setOpen(true);
      // petit délai pour laisser le DOM se peindre
      requestAnimationFrame(() => {
        sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [style.anchor]);

  if (products.length === 0) return null;

  const titleSingular = variant === "out" ? "produit en rupture" : "produit à réapprovisionner";
  const titlePlural = variant === "out" ? "produits en rupture" : "produits à réapprovisionner";
  const subline = variant === "out"
    ? "Touche +1, +5, +10 pour remettre du stock immédiatement"
    : "Bientôt en rupture — réapprovisionne en un clic";

  return (
    <div
      ref={sectionRef}
      id={style.anchor}
      className="mb-5 md:mb-6 rounded-2xl border overflow-hidden scroll-mt-24"
      style={{ background: style.bg, borderColor: style.border }}
    >
      <button
        type="button"
        onClick={() => setOpen(s => !s)}
        className="w-full flex items-center gap-3 px-4 py-3 md:px-5 md:py-3.5 text-left"
      >
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: style.iconBg, color: style.iconColor }}
        >
          <Icon className="w-4 h-4" strokeWidth={2.4} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[13.5px] md:text-sm font-semibold" style={{ color: style.titleColor }}>
            {products.length} {products.length > 1 ? titlePlural : titleSingular}
          </div>
          <div className="text-[11.5px] mt-0.5" style={{ color: style.subColor }}>
            {subline}
          </div>
        </div>
        <ChevronDown
          className="w-4 h-4 shrink-0 transition-transform"
          style={{
            color: style.subColor,
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>

      {open && (
        <div
          className="border-t"
          style={{ borderColor: style.border }}
        >
          <ul className="divide-y" style={{ borderColor: style.border }}>
            {products.map(p => (
              <StockRow key={p.id} product={p} variant={variant} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function StockRow({ product, variant }: { product: Product; variant: Variant }) {
  const style = VARIANT_STYLE[variant];
  const presets = presetsFor(product.unit);
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimisticStock, setOptimisticStock] = useState<number | null>(null);
  const [justAdded, setJustAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customValue, setCustomValue] = useState("");

  const currentStock = optimisticStock ?? product.stock;

  function commit(delta: number) {
    setError(null);
    const next = Number((currentStock + delta).toFixed(3));
    setOptimisticStock(next);
    startTransition(async () => {
      const res = await addStock(product.id, delta);
      if ("error" in res && res.error) {
        setOptimisticStock(currentStock);
        setError(res.error);
        return;
      }
      if ("newStock" in res && typeof res.newStock === "number") {
        setOptimisticStock(res.newStock);
      }
      setJustAdded(true);
      // Force le refresh immédiat de la cloche de notifications + de la page
      // (sans attendre le polling 60 s ni le realtime Supabase qui peut être
      // bloqué par RLS). La cloche écoute ce custom event en plus du polling.
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("noqta:refresh-notifications"));
      }
      router.refresh();
      window.setTimeout(() => setJustAdded(false), 1500);
    });
  }

  function handleCustom(e: React.FormEvent) {
    e.preventDefault();
    const v = parseFloat(customValue.replace(",", "."));
    if (!Number.isFinite(v) || v <= 0) {
      setError("Quantité invalide");
      return;
    }
    commit(v);
    setCustomValue("");
    setCustomOpen(false);
  }

  return (
    <li className="px-4 py-3 md:px-5 md:py-3.5">
      <div className="flex items-center gap-3 mb-2.5">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-xl"
          style={{ background: "white" }}
        >
          {product.icon || "📦"}
        </div>
        <div className="flex-1 min-w-0">
          <Link
            href={`/catalog/${product.id}/edit`}
            className="text-[13.5px] md:text-sm font-semibold leading-tight font-display block truncate hover:underline"
            style={{ letterSpacing: "-0.012em", color: "var(--color-ink)" }}
          >
            {product.name}
          </Link>
          <div className="text-[11px] mt-0.5 flex items-center gap-1.5" style={{ color: "var(--color-stone-warm)" }}>
            <span>Stock&nbsp;:</span>
            <span
              className="tabular font-semibold transition-colors"
              style={{
                color: currentStock <= 0
                  ? "var(--color-oxblood)"
                  : currentStock <= LOW_STOCK_THRESHOLD
                    ? "var(--color-copper)"
                    : "var(--color-olive)",
              }}
            >
              {formatQty(currentStock, product.unit)}
            </span>
            {justAdded && (
              <span
                className="inline-flex items-center gap-1 text-[10.5px] font-semibold ml-1"
                style={{ color: "var(--color-olive)" }}
              >
                <Check className="w-3 h-3" strokeWidth={2.6} /> ajouté
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap pl-[52px]">
        {presets.map(d => (
          <button
            key={d}
            type="button"
            disabled={pending}
            onClick={() => commit(d)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-semibold tabular bg-white transition-colors hover:bg-stone-50 disabled:opacity-60"
            style={{
              color: style.titleColor,
              boxShadow: `inset 0 0 0 1px ${style.border}`,
            }}
          >
            <Plus className="w-3 h-3" strokeWidth={2.6} />
            {d}{unitLabel(product.unit)}
          </button>
        ))}

        {customOpen ? (
          <form onSubmit={handleCustom} className="inline-flex items-center gap-1">
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              autoFocus
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              onBlur={() => { if (!customValue) setCustomOpen(false); }}
              placeholder="qté"
              className="w-20 px-2 py-1.5 rounded-lg text-[12px] font-semibold tabular bg-white"
              style={{ boxShadow: `inset 0 0 0 1px ${style.border}`, color: "var(--color-ink)" }}
            />
            <button
              type="submit"
              disabled={pending || !customValue}
              className="px-2.5 py-1.5 rounded-lg text-[12px] font-semibold transition-colors disabled:opacity-60"
              style={{ background: style.titleColor, color: "white" }}
            >
              OK
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setCustomOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[12px] font-medium bg-transparent transition-colors hover:bg-white/60"
            style={{ color: style.subColor }}
            aria-label="Quantité personnalisée"
          >
            <Pencil className="w-3 h-3" strokeWidth={2.2} />
            Autre
          </button>
        )}

        {pending && (
          <Loader2
            className="w-3.5 h-3.5 animate-spin ml-1"
            style={{ color: style.subColor }}
          />
        )}
      </div>

      {error && (
        <div
          className="mt-2 pl-[52px] text-[11px] font-medium"
          style={{ color: "var(--color-oxblood)" }}
        >
          {error}
        </div>
      )}
    </li>
  );
}
