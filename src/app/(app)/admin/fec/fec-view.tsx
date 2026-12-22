"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft, FileSpreadsheet, Loader2, Settings2,
  CalendarRange, CalendarClock, Download,
} from "lucide-react";
import { useDialog } from "@/components/dialog-provider";
import type { FECExport } from "@/lib/types";

const fmtEUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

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

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function FECView({ exports }: { exports: FECExport[] }) {
  const router = useRouter();
  const dialog = useDialog();
  const [pending, startTransition] = useTransition();
  const [showCustom, setShowCustom] = useState(false);

  function downloadFEC(from: string, to: string) {
    startTransition(async () => {
      const r = await fetch(`/api/fec/export?from=${from}&to=${to}`, { method: "GET" });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        await dialog.alert({
          title: "Export impossible",
          message: j.error || `Erreur serveur (${r.status})`,
          tone: "error",
        });
        return;
      }
      const filename =
        r.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ??
        `FEC-${from}-${to}.txt`;
      const totalOrders = r.headers.get("X-FEC-Orders-Count");
      const lineCount = r.headers.get("X-FEC-Line-Count");
      const sha = r.headers.get("X-FEC-SHA256");

      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      await dialog.alert({
        title: "Export FEC généré",
        message: `${filename}\n${totalOrders} ticket(s) · ${lineCount} écriture(s)\nSHA-256 : ${sha?.slice(0, 16)}…`,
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
          <div className="eyebrow mb-2">Comptabilité</div>
          <h1 className="text-3xl md:text-5xl font-display leading-none" style={{ letterSpacing: "-0.025em" }}>
            Export FEC
          </h1>
          <p className="mt-3 text-sm md:text-base" style={{ color: "var(--color-stone)" }}>
            Fichier des Écritures Comptables — arrêté 29/07/2013.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
        <ActionTile
          icon={CalendarRange}
          label="Mois écoulé"
          hint={`${lm.start} → ${lm.end}`}
          disabled={pending}
          onClick={() => downloadFEC(lm.start, lm.end)}
        />
        <ActionTile
          icon={CalendarClock}
          label="Année écoulée"
          hint={`${ly.start} → ${ly.end}`}
          disabled={pending}
          onClick={() => downloadFEC(ly.start, ly.end)}
        />
      </div>

      <button
        type="button"
        onClick={() => setShowCustom(true)}
        disabled={pending}
        className="w-full rounded-2xl p-3 flex items-center gap-3 mb-5 disabled:opacity-60"
        style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
      >
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center"
          style={{ background: "rgba(28,22,18,0.06)" }}
        >
          <Settings2 className="w-4 h-4" />
        </div>
        <div className="min-w-0 text-left">
          <div className="text-sm font-medium font-display">Période personnalisée</div>
          <div className="text-[11px]" style={{ color: "var(--color-stone-warm)" }}>
            Pour un export sur-mesure
          </div>
        </div>
      </button>

      {pending && (
        <div className="flex items-center gap-2 text-sm mb-4" style={{ color: "var(--color-stone-warm)" }}>
          <Loader2 className="w-4 h-4 animate-spin" />
          Génération du FEC en cours…
        </div>
      )}

      <h2 className="text-sm font-semibold mb-2 font-display">Historique des exports</h2>
      {exports.length === 0 && (
        <div className="text-center py-12 text-sm" style={{ color: "var(--color-stone-warm)" }}>
          Aucun export FEC pour le moment
        </div>
      )}

      <div className="space-y-2">
        {exports.map((e) => <ExportRow key={e.id} e={e} />)}
      </div>

      {showCustom && (
        <CustomExportModal
          onClose={() => setShowCustom(false)}
          onSubmit={(from, to) => {
            setShowCustom(false);
            downloadFEC(from, to);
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
      <div
        className="w-9 h-9 rounded-xl flex items-center justify-center"
        style={{
          background: "rgba(150,43,48,0.08)",
          color: "var(--color-oxblood)",
        }}
      >
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium font-display truncate">{label}</div>
        <div className="text-[11px] truncate" style={{ color: "var(--color-stone-warm)" }}>{hint}</div>
      </div>
    </button>
  );
}

function ExportRow({ e }: { e: FECExport }) {
  return (
    <div
      className="rounded-2xl p-3 flex items-start gap-3"
      style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
    >
      <div
        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: "rgba(28,22,18,0.06)", color: "var(--color-oxblood)" }}
      >
        <Download className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium font-display truncate">{e.file_name}</div>
        <div className="text-[11px] mt-0.5" style={{ color: "var(--color-stone-warm)" }}>
          {e.period_start} → {e.period_end} · généré le{" "}
          {new Date(e.requested_at).toLocaleString("fr-FR", {
            day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
          })}
        </div>
        <div className="text-xs mt-1.5">
          {e.total_orders_count} ticket(s) · {e.line_count} écriture(s) ·{" "}
          <strong>{fmtEUR.format(Number(e.total_ttc))}</strong>
        </div>
        <div
          className="text-[9px] mt-1.5 font-mono truncate opacity-50"
          title={e.sha256}
          style={{ color: "var(--color-stone-warm)" }}
        >
          sha256:{e.sha256.slice(0, 16)}…
        </div>
      </div>
    </div>
  );
}

function CustomExportModal({
  onClose, onSubmit,
}: {
  onClose: () => void;
  onSubmit: (from: string, to: string) => void;
}) {
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`);
  const [to, setTo] = useState(todayISO());

  return (
    <div
      className="fixed inset-0 z-40 flex items-end animate-fade-in"
      style={{ background: "rgba(28,22,18,0.5)", backdropFilter: "blur(4px)" }}
    >
      <div
        className="relative w-full max-w-md mx-auto rounded-t-3xl animate-slide-up"
        style={{ background: "var(--color-bone)" }}
      >
        <div className="pt-3 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full" style={{ background: "rgba(28,22,18,0.15)" }} />
        </div>
        <div className="px-6 py-3">
          <h2 className="text-xl font-medium font-display">Export FEC personnalisé</h2>
          <p className="text-xs" style={{ color: "var(--color-stone-warm)" }}>
            Toutes les ventes payées entre les deux bornes (incluses)
          </p>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); onSubmit(from, to); }}
          className="px-6 py-2 space-y-3"
        >
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Début</Label>
              <input
                type="date" value={from} onChange={(e) => setFrom(e.target.value)}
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
                type="date" value={to} onChange={(e) => setTo(e.target.value)}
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
              Générer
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
    <div
      className="text-[10px] font-semibold uppercase mb-1.5"
      style={{ color: "var(--color-stone-warm)", letterSpacing: "0.15em" }}
    >
      {children}
    </div>
  );
}
