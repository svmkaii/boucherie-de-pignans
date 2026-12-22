"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft, ClipboardCheck, Loader2, CalendarDays,
  CalendarRange, CalendarClock, Settings2,
} from "lucide-react";
import { useDialog } from "@/components/dialog-provider";
import type { Closure, ClosureKind } from "@/lib/types";

const fmtEUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function lastMonthBounds(): { start: string; end: string } {
  const now = new Date();
  const firstOfThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastOfPrevMonth = new Date(firstOfThisMonth.getTime() - 1);
  const firstOfPrevMonth = new Date(lastOfPrevMonth.getFullYear(), lastOfPrevMonth.getMonth(), 1);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { start: iso(firstOfPrevMonth), end: iso(lastOfPrevMonth) };
}

function lastYearBounds(): { start: string; end: string } {
  const y = new Date().getFullYear() - 1;
  return { start: `${y}-01-01`, end: `${y}-12-31` };
}

const KIND_LABELS: Record<ClosureKind, string> = {
  daily: "Journalière",
  monthly: "Mensuelle",
  annual: "Annuelle",
};

export function ClosuresView({ closures }: { closures: Closure[] }) {
  const router = useRouter();
  const dialog = useDialog();
  const [pending, startTransition] = useTransition();
  const [showCustom, setShowCustom] = useState(false);

  async function close(kind: ClosureKind, period_start: string, period_end: string, label: string) {
    const ok = await dialog.confirm({
      title: `Clôturer la période ${label} ?`,
      message:
        "Cette action est définitive : la clôture sera signée et inaltérable. " +
        "Si la chaîne des tickets est cassée, la clôture sera refusée.",
      confirmLabel: "Clôturer",
    });
    if (!ok) return;

    startTransition(async () => {
      const r = await fetch("/api/admin/close-period", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, period_start, period_end }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        await dialog.alert({
          title: "Clôture impossible",
          message: j.error || "Erreur serveur",
          tone: "error",
        });
        return;
      }
      const c = j.closure as Closure;
      await dialog.alert({
        title: "Clôture signée",
        message: `${KIND_LABELS[c.kind]} · ${c.period_start} → ${c.period_end}\n` +
          `${c.total_orders_count} ticket(s) · ${fmtEUR.format(Number(c.total_ttc))}\n` +
          `n°${c.sequence_no} · hash ${c.row_hash.slice(0, 16)}…`,
      });
      router.refresh();
    });
  }

  const lm = useMemo(lastMonthBounds, []);
  const ly = useMemo(lastYearBounds, []);

  return (
    <div className="animate-fade-up md:max-w-4xl">
      <header className="mb-7 md:mb-10 flex items-center gap-3">
        <Link
          href="/admin/users"
          className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center"
          style={{ background: "rgba(28,22,18,0.06)" }}
        >
          <ChevronLeft className="w-4 h-4" />
        </Link>
        <div>
          <div className="eyebrow mb-2">NF525</div>
          <h1 className="text-3xl md:text-5xl font-display leading-none" style={{ letterSpacing: "-0.025em" }}>
            Clôtures Z
          </h1>
          <p className="mt-3 text-sm md:text-base" style={{ color: "var(--color-stone)" }}>
            États récapitulatifs signés et inaltérables.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3">
        <ActionTile
          icon={CalendarDays}
          label="Aujourd'hui"
          hint="Clôture journalière"
          disabled={pending}
          onClick={() => close("daily", todayISO(), todayISO(), "d'aujourd'hui")}
        />
        <ActionTile
          icon={CalendarRange}
          label="Mois écoulé"
          hint={`${lm.start} → ${lm.end}`}
          disabled={pending}
          onClick={() => close("monthly", lm.start, lm.end, "du mois écoulé")}
        />
        <ActionTile
          icon={CalendarClock}
          label="Année écoulée"
          hint={`${ly.start} → ${ly.end}`}
          disabled={pending}
          onClick={() => close("annual", ly.start, ly.end, "de l'année écoulée")}
        />
      </div>

      <button
        type="button"
        onClick={() => setShowCustom(true)}
        disabled={pending}
        className="w-full rounded-2xl p-3 flex items-center gap-3 mb-5 disabled:opacity-60"
        style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
      >
        <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "rgba(28,22,18,0.06)" }}>
          <Settings2 className="w-4 h-4" />
        </div>
        <div className="min-w-0 text-left">
          <div className="text-sm font-medium font-display">Période personnalisée</div>
          <div className="text-[11px]" style={{ color: "var(--color-stone-warm)" }}>
            Pour rattraper une clôture oubliée
          </div>
        </div>
      </button>

      {pending && (
        <div className="flex items-center gap-2 text-sm mb-4" style={{ color: "var(--color-stone-warm)" }}>
          <Loader2 className="w-4 h-4 animate-spin" />
          Clôture en cours…
        </div>
      )}

      <h2 className="text-sm font-semibold mb-2 font-display">Historique</h2>
      {closures.length === 0 && (
        <div className="text-center py-12 text-sm" style={{ color: "var(--color-stone-warm)" }}>
          Aucune clôture signée pour le moment
        </div>
      )}

      <div className="space-y-2">
        {closures.map((c) => <ClosureRow key={c.id} c={c} />)}
      </div>

      {showCustom && (
        <CustomCloseModal
          onClose={() => setShowCustom(false)}
          onSubmit={(kind, start, end) => {
            setShowCustom(false);
            close(kind, start, end, `${KIND_LABELS[kind].toLowerCase()} (${start} → ${end})`);
          }}
        />
      )}
    </div>
  );
}

function ActionTile({
  icon: Icon, label, hint, disabled, onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  hint: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="rounded-2xl p-3 flex items-center gap-3 text-left disabled:opacity-60"
      style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
    >
      <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{
        background: "rgba(150,43,48,0.08)", color: "var(--color-oxblood)",
      }}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium font-display truncate">{label}</div>
        <div className="text-[11px] truncate" style={{ color: "var(--color-stone-warm)" }}>{hint}</div>
      </div>
    </button>
  );
}

function ClosureRow({ c }: { c: Closure }) {
  return (
    <div
      className="rounded-2xl p-3 flex items-start gap-3"
      style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
    >
      <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{
        background: c.chain_intact ? "rgba(85,107,47,0.12)" : "rgba(150,43,48,0.1)",
        color: c.chain_intact ? "var(--color-olive)" : "var(--color-oxblood)",
      }}>
        <ClipboardCheck className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium font-display">{KIND_LABELS[c.kind]}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded font-mono" style={{
            background: "rgba(28,22,18,0.05)", color: "var(--color-stone-warm)",
          }}>
            #{c.sequence_no}
          </span>
        </div>
        <div className="text-[11px] mt-0.5" style={{ color: "var(--color-stone-warm)" }}>
          {c.period_start} → {c.period_end} · signée le{" "}
          {new Date(c.signed_at).toLocaleString("fr-FR", {
            day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
          })}
        </div>
        <div className="text-xs mt-1.5">
          {c.total_orders_count} ticket{c.total_orders_count > 1 ? "s" : ""} · <strong>{fmtEUR.format(Number(c.total_ttc))}</strong>
          <span style={{ color: "var(--color-stone-warm)" }}>
            {" "}· cumul {fmtEUR.format(Number(c.grand_total_ttc))} ({c.grand_total_orders_count} tickets)
          </span>
        </div>
        <div className="text-[9px] mt-1.5 font-mono truncate opacity-50" title={c.row_hash} style={{
          color: "var(--color-stone-warm)",
        }}>
          {c.row_hash.slice(0, 16)}…
        </div>
      </div>
    </div>
  );
}

function CustomCloseModal({
  onClose, onSubmit,
}: {
  onClose: () => void;
  onSubmit: (kind: ClosureKind, start: string, end: string) => void;
}) {
  const [kind, setKind] = useState<ClosureKind>("daily");
  const [start, setStart] = useState(todayISO());
  const [end, setEnd] = useState(todayISO());

  return (
    <div className="fixed inset-0 z-40 flex items-end animate-fade-in" style={{
      background: "rgba(28,22,18,0.5)", backdropFilter: "blur(4px)",
    }}>
      <div className="relative w-full max-w-md mx-auto rounded-t-3xl animate-slide-up" style={{
        background: "var(--color-bone)",
      }}>
        <div className="pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full" style={{ background: "rgba(28,22,18,0.15)" }} />
        </div>
        <div className="px-6 py-3">
          <h2 className="text-xl font-medium font-display">Clôture personnalisée</h2>
          <p className="text-xs" style={{ color: "var(--color-stone-warm)" }}>
            Choisir le type et les bornes de période
          </p>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); onSubmit(kind, start, end); }}
          className="px-6 py-2 space-y-3"
        >
          <div>
            <Label>Type</Label>
            <div className="grid grid-cols-3 gap-2">
              {(["daily", "monthly", "annual"] as ClosureKind[]).map((k) => (
                <label
                  key={k}
                  className="rounded-xl p-3 border cursor-pointer flex items-center justify-center"
                  style={{
                    background: kind === k ? "var(--color-ink)" : "white",
                    color: kind === k ? "var(--color-bone-2)" : "var(--color-ink)",
                    borderColor: "rgba(28,22,18,0.08)",
                  }}
                >
                  <input
                    type="radio" name="kind" value={k}
                    checked={kind === k} onChange={() => setKind(k)}
                    className="sr-only"
                  />
                  <span className="text-sm">{KIND_LABELS[k]}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Début</Label>
              <input
                type="date" value={start} onChange={(e) => setStart(e.target.value)}
                required
                className="w-full rounded-xl border"
                style={{
                  background: "white", borderColor: "rgba(28,22,18,0.08)",
                  padding: "12px 14px", fontSize: "15px", outline: "none",
                }}
              />
            </div>
            <div>
              <Label>Fin</Label>
              <input
                type="date" value={end} onChange={(e) => setEnd(e.target.value)}
                required
                className="w-full rounded-xl border"
                style={{
                  background: "white", borderColor: "rgba(28,22,18,0.08)",
                  padding: "12px 14px", fontSize: "15px", outline: "none",
                }}
              />
            </div>
          </div>

          <div className="pt-2 flex gap-2">
            <button
              type="button" onClick={onClose}
              className="flex-1 py-3 rounded-xl text-sm font-medium"
              style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="flex-1 py-3 rounded-xl text-sm font-semibold"
              style={{ background: "var(--color-ink)", color: "var(--color-bone-2)" }}
            >
              Clôturer
            </button>
          </div>
        </form>
        <div className="h-6" />
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-[10px] font-semibold uppercase mb-1.5" style={{
      color: "var(--color-stone-warm)", letterSpacing: "0.15em",
    }}>
      {children}
    </div>
  );
}
