"use client";

import {
  useEffect, useState, useRef, useCallback,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell, BellRing, AlertTriangle, ShieldAlert, ShieldCheck,
  PackageX, PackageMinus, Barcode, Clock, Database, ScrollText,
  Building2, CheckCircle2, X, ArrowUpRight, Loader2,
  type LucideIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { AppNotification, NotifLevel, NotifIcon } from "@/lib/notifications";

type BellVariant = "header" | "sidebar" | "brand";

const ICONS: Record<NotifIcon, LucideIcon> = {
  alert: AlertTriangle,
  "shield-alert": ShieldAlert,
  "package-off": PackageX,
  "package-warn": PackageMinus,
  "barcode-off": Barcode,
  clock: Clock,
  database: Database,
  scroll: ScrollText,
  "shield-check": ShieldCheck,
  building: Building2,
};

const LEVEL_META: Record<NotifLevel, { color: string; bg: string; ring: string; label: string }> = {
  critical: {
    color: "var(--color-oxblood)",
    bg: "rgba(150,43,48,0.10)",
    ring: "rgba(150,43,48,0.22)",
    label: "Critique",
  },
  warning: {
    color: "var(--color-copper)",
    bg: "rgba(184,115,51,0.12)",
    ring: "rgba(184,115,51,0.22)",
    label: "À traiter",
  },
  info: {
    color: "#3B6AA0",
    bg: "rgba(59,106,160,0.10)",
    ring: "rgba(59,106,160,0.22)",
    label: "Info",
  },
};

/**
 * Cloche de notifications — badge avec compteur, panneau dropdown desktop
 * + bottom-sheet mobile. Re-sonde l'API toutes les 60 s + au focus fenêtre
 * + sur changements realtime des tables orders/products.
 *
 * Détection live : quand une nouvelle notif arrive (compteur augmente), on
 * déclenche un pulse visuel sur la cloche + un bip discret WebAudio. Le
 * premier chargement ne déclenche rien.
 */
export function NotificationsBell({
  variant = "header",
}: {
  /** "header" = bouton arrondi gris (app-header mobile)
   *  "sidebar" = pleine largeur dans la sidebar (legacy)
   *  "brand"   = petit bouton icône compact à placer dans le header brand */
  variant?: BellVariant;
}) {
  const [notifs, setNotifs] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [pulsing, setPulsing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  // Compteur précédent pour détecter une augmentation, et flag "1er chargement"
  // pour ne pas faire pulser/biper la cloche au mount initial.
  const prevTotalRef = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/notifications", { cache: "no-store" });
      if (!r.ok) return;
      const j = await r.json();
      setNotifs(Array.isArray(j.notifications) ? j.notifications : []);
    } catch {
      // silencieux — on retentera au prochain tick
    } finally {
      setLoading(false);
    }
  }, []);

  // Ref stable vers refresh pour les effets qui ne doivent pas se re-monter
  const refreshRef = useRef(refresh);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);

  // Premier chargement
  useEffect(() => { refresh(); }, [refresh]);

  // Polling 60 s
  useEffect(() => {
    const id = window.setInterval(() => refreshRef.current(), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Au retour de focus / visibilité
  useEffect(() => {
    function onFocus() { refreshRef.current(); }
    function onVisible() {
      if (document.visibilityState === "visible") refreshRef.current();
    }
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Realtime — re-sonde dès qu'une table source de notif change.
  // Nom de canal unique par mount : en dev (Strict Mode), le 1er cleanup
  // (`removeChannel` async) n'est pas terminé quand le 2nd mount s'exécute,
  // donc réutiliser le même nom renvoie un canal déjà `.subscribe()`-é et
  // les `.on()` lèvent "cannot add postgres_changes after subscribe()".
  //
  // Tables couvertes :
  // - orders : tickets en attente / chaîne NF525 / activité ventes
  // - products : ruptures stock, codes-barres manquants, stock bas
  // - tenants : infos légales complétées (SIRET, TVA, etc.)
  // - closures : clôture journalière effectuée
  // - backup_archives : nouveau backup généré
  //
  // → ces tables doivent être dans la publication `supabase_realtime`
  //   (cf. migration 0015_realtime_publication_extend.sql).
  useEffect(() => {
    const supabase = createClient();
    // Debounce léger : un batch d'updates ne déclenche qu'un seul refresh
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const trigger = () => {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => refreshRef.current(), 150);
    };
    const channel = supabase
      .channel(`notifications:changes:${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "products" }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "tenants" }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "closures" }, trigger)
      .on("postgres_changes", { event: "*", schema: "public", table: "backup_archives" }, trigger)
      .subscribe();
    return () => {
      if (debounce) clearTimeout(debounce);
      supabase.removeChannel(channel);
    };
  }, []);

  // Refresh à chaque changement de route Next.
  // Couvre les cas où realtime n'a pas suffi (action côté serveur sans event
  // postgres, ex. tenant info via SDK admin, ou migration de schéma). Skip le
  // tout 1er rendu — l'effet "Premier chargement" s'en charge déjà.
  const isFirstPathRef = useRef(true);
  useEffect(() => {
    if (isFirstPathRef.current) {
      isFirstPathRef.current = false;
      return;
    }
    refreshRef.current();
  }, [pathname]);

  // Custom event global — n'importe quel code client peut forcer un refresh
  // via `window.dispatchEvent(new Event("noqta:refresh-notifications"))`.
  useEffect(() => {
    function onRefresh() { refreshRef.current(); }
    window.addEventListener("noqta:refresh-notifications", onRefresh);
    return () => window.removeEventListener("noqta:refresh-notifications", onRefresh);
  }, []);

  // Un groupe = une entrée AppNotification, mais on veut compter les *items*
  // à régler (ex. "5 produits en rupture" → 5, pas 1). Le serveur renvoie
  // `badge: "5"` pour les groupes agrégés ; on retombe sur 1 si pas de badge.
  function itemsOf(n: AppNotification): number {
    if (!n.badge) return 1;
    const m = n.badge.match(/\d+/);
    return m ? parseInt(m[0], 10) || 1 : 1;
  }
  const sumItems = (level: NotifLevel) =>
    notifs.filter(n => n.level === level).reduce((acc, n) => acc + itemsOf(n), 0);
  const counts = {
    critical: sumItems("critical"),
    warning: sumItems("warning"),
    info: sumItems("info"),
  };
  const total = counts.critical + counts.warning + counts.info;
  const hasCritical = counts.critical > 0;
  const hasAlert = total > 0;

  // À l'ouverture du panneau : refresh immédiat pour avoir le dernier état
  // (cas où l'utilisateur a réglé un souci puis ouvre directement la cloche).
  const openPanel = useCallback(() => {
    setPulsing(false);
    setOpen(true);
    refreshRef.current();
  }, []);

  // Détection "nouvelle notif arrivée" : pulse + son. Ignore le 1er load.
  useEffect(() => {
    if (loading) return;
    const prev = prevTotalRef.current;
    if (prev === null) {
      prevTotalRef.current = total;
      return;
    }
    if (total > prev) {
      setPulsing(true);
      playChime(hasCritical);
      const t = window.setTimeout(() => setPulsing(false), 2400);
      prevTotalRef.current = total;
      return () => window.clearTimeout(t);
    }
    prevTotalRef.current = total;
  }, [total, loading, hasCritical]);

  return (
    <>
      {variant === "brand" ? (
        <button
          ref={buttonRef}
          onClick={openPanel}
          aria-label={`Notifications${total ? ` (${total})` : ""}`}
          className="relative w-9 h-9 rounded-xl flex items-center justify-center transition-all shrink-0 hover:scale-[1.04] active:scale-95"
          style={{
            background: hasCritical
              ? "rgba(150,43,48,0.10)"
              : hasAlert
                ? "rgba(184,115,51,0.10)"
                : "rgba(28,22,18,0.04)",
            color: hasCritical
              ? "var(--color-oxblood)"
              : hasAlert
                ? "var(--color-copper)"
                : "var(--color-stone-warm)",
            boxShadow: hasAlert
              ? `inset 0 0 0 1px ${hasCritical ? "rgba(150,43,48,0.18)" : "rgba(184,115,51,0.18)"}`
              : "inset 0 0 0 1px rgba(28,22,18,0.06)",
          }}
        >
          {pulsing && (
            <span
              aria-hidden
              className="absolute inset-0 rounded-xl pointer-events-none animate-bell-ping"
              style={{
                boxShadow: `0 0 0 0 ${hasCritical ? "rgba(150,43,48,0.55)" : "rgba(184,115,51,0.55)"}`,
              }}
            />
          )}
          <span
            className="relative flex items-center justify-center"
            style={pulsing ? { animation: "bell-shake 0.9s ease-in-out 0s 2" } : undefined}
          >
            {hasAlert
              ? <BellRing className="w-[17px] h-[17px]" strokeWidth={2.2} />
              : <Bell className="w-[17px] h-[17px]" strokeWidth={1.8} />}
          </span>
          <Badge count={total} critical={hasCritical} compact />
        </button>
      ) : variant === "header" ? (
        <button
          ref={buttonRef}
          onClick={openPanel}
          aria-label={`Notifications${total ? ` (${total})` : ""}`}
          className="relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors shrink-0"
          style={{
            background: hasCritical ? "rgba(150,43,48,0.10)" : "rgba(28,22,18,0.06)",
            color: hasCritical ? "var(--color-oxblood)" : "var(--color-ink)",
          }}
        >
          {pulsing && (
            <span
              aria-hidden
              className="absolute inset-0 rounded-xl pointer-events-none animate-bell-ping"
              style={{
                boxShadow: `0 0 0 0 ${hasCritical ? "rgba(150,43,48,0.55)" : "rgba(184,115,51,0.55)"}`,
              }}
            />
          )}
          <span
            className="relative flex items-center justify-center"
            style={pulsing ? { animation: "bell-shake 0.9s ease-in-out 0s 2" } : undefined}
          >
            {hasAlert
              ? <BellRing className="w-5 h-5" strokeWidth={2.2} />
              : <Bell className="w-5 h-5" strokeWidth={1.8} />}
          </span>
          <Badge count={total} critical={hasCritical} />
        </button>
      ) : (
        <button
          ref={buttonRef}
          onClick={openPanel}
          aria-label={`Notifications${total ? ` (${total})` : ""}`}
          className="relative w-full flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] transition-colors"
          style={{
            background: open
              ? "var(--color-ink)"
              : hasCritical
                ? "rgba(150,43,48,0.08)"
                : "transparent",
            color: open
              ? "var(--color-bone-2)"
              : hasCritical
                ? "var(--color-oxblood)"
                : "var(--color-ink)",
            fontWeight: hasAlert ? 600 : 500,
            letterSpacing: "-0.01em",
          }}
        >
          <span className="relative shrink-0">
            {hasAlert ? <BellRing className="w-[18px] h-[18px]" strokeWidth={2.2} /> : <Bell className="w-[18px] h-[18px]" strokeWidth={1.8} />}
            <Badge count={total} critical={hasCritical} compact />
          </span>
          <span className="truncate">Notifications</span>
          {total > 0 && (
            <span
              className="ml-auto text-[11px] tabular font-bold px-2 py-0.5 rounded-full"
              style={{
                background: hasCritical ? "var(--color-oxblood)" : "rgba(28,22,18,0.10)",
                color: hasCritical ? "var(--color-bone-2)" : "var(--color-ink)",
              }}
            >
              {total}
            </span>
          )}
        </button>
      )}

      {open && (
        <NotificationsPanel
          notifs={notifs}
          loading={loading}
          counts={counts}
          anchor={buttonRef.current}
          variant={variant}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/* ============================================================================
   Son discret WebAudio — un bip court, doux, généré à la volée.
   Pas de fichier audio à charger, fonctionne offline.
   Couper le son tant que l'onglet n'a pas eu un focus (autoplay policy).
   ========================================================================== */
let audioCtx: AudioContext | null = null;
let userHasInteracted = false;
if (typeof window !== "undefined") {
  const flag = () => { userHasInteracted = true; };
  window.addEventListener("pointerdown", flag, { once: true, capture: true });
  window.addEventListener("keydown", flag, { once: true, capture: true });
}

function playChime(critical: boolean) {
  if (typeof window === "undefined") return;
  if (!userHasInteracted) return;
  try {
    type AnyCtx = typeof AudioContext;
    const Ctor: AnyCtx | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: AnyCtx }).webkitAudioContext;
    if (!Ctor) return;
    if (!audioCtx) audioCtx = new Ctor();
    const ctx = audioCtx;
    const now = ctx.currentTime;
    // Critique : 2 notes descendantes ; sinon : 2 notes ascendantes douces
    const notes = critical ? [880, 660] : [660, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = now + i * 0.13;
      const end = start + 0.18;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.07, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    });
  } catch {
    // pas de son si le navigateur refuse, on ignore silencieusement
  }
}

function Badge({ count, critical, compact = false }: { count: number; critical: boolean; compact?: boolean }) {
  if (count <= 0) return null;
  const size = compact ? 16 : 18;
  return (
    <span
      className="absolute -top-1 -right-1 font-bold flex items-center justify-center rounded-full pointer-events-none"
      style={{
        minWidth: size,
        height: size,
        padding: "0 4px",
        fontSize: compact ? 9 : 10,
        background: critical ? "var(--color-oxblood)" : "var(--color-copper)",
        color: "white",
        boxShadow: "0 2px 6px -1px rgba(28,22,18,0.45), 0 0 0 2px var(--color-bone)",
        letterSpacing: 0,
      }}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/* ============================================================================
   Panel — dropdown desktop / bottom sheet mobile
   ========================================================================== */
function NotificationsPanel({
  notifs, loading, counts, anchor, variant, onClose,
}: {
  notifs: AppNotification[];
  loading: boolean;
  counts: { critical: number; warning: number; info: number };
  anchor: HTMLElement | null;
  variant: BellVariant;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Position dropdown desktop selon le bouton ancrant
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!anchor) return;
    function compute() {
      if (!anchor) return;
      const r = anchor.getBoundingClientRect();
      const panelWidth = 380;
      let left: number;
      let top: number;
      if (variant === "sidebar") {
        // Panel sort à droite du bouton pleine largeur (sidebar legacy)
        left = r.right + 12;
        top = r.top;
      } else if (variant === "brand") {
        // Petit bouton dans le header sidebar : panel s'ouvre vers la droite,
        // aligné sur le top du bouton (déborde vers le contenu principal).
        left = r.right + 12;
        top = r.top - 4;
      } else {
        // header mobile : dropdown sous le bouton, aligné à droite
        left = r.right - panelWidth;
        top = r.bottom + 8;
      }
      const minLeft = 16;
      const maxLeft = window.innerWidth - panelWidth - 16;
      if (left < minLeft) left = minLeft;
      if (left > maxLeft) left = maxLeft;
      setPos({ top, left });
    }
    compute();
    window.addEventListener("resize", compute);
    window.addEventListener("scroll", compute, true);
    return () => {
      window.removeEventListener("resize", compute);
      window.removeEventListener("scroll", compute, true);
    };
  }, [anchor, variant]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 animate-fade-in"
      style={{ background: "rgba(28,22,18,0.18)" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
    >
      {/* === Mobile : bottom sheet === */}
      <div
        className="md:hidden absolute left-0 right-0 bottom-0 animate-slide-up flex flex-col rounded-t-3xl"
        style={{
          background: "rgba(252,250,246,0.96)",
          backdropFilter: "saturate(220%) blur(40px)",
          WebkitBackdropFilter: "saturate(220%) blur(40px)",
          maxHeight: "88dvh",
          boxShadow: "0 -24px 60px -12px rgba(28,22,18,0.32)",
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full" style={{ background: "rgba(28,22,18,0.15)" }} />
        </div>
        <PanelHeader counts={counts} onClose={onClose} />
        <div className="flex-1 overflow-y-auto px-4 pb-6">
          <PanelBody notifs={notifs} loading={loading} onClose={onClose} />
        </div>
      </div>

      {/* === Desktop : dropdown ancré === */}
      <div
        ref={panelRef}
        className="hidden md:flex md:flex-col fixed animate-fade-up rounded-2xl"
        style={{
          top: pos?.top ?? 80,
          left: pos?.left ?? 80,
          width: 380,
          maxHeight: "min(72vh, 640px)",
          background: "rgba(252,250,246,0.96)",
          backdropFilter: "saturate(220%) blur(40px)",
          WebkitBackdropFilter: "saturate(220%) blur(40px)",
          border: "0.5px solid rgba(255,255,255,0.6)",
          boxShadow: "0 24px 60px -12px rgba(28,22,18,0.32), inset 0 1px 0 0 rgba(255,255,255,0.55)",
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <PanelHeader counts={counts} onClose={onClose} />
        <div className="flex-1 overflow-y-auto px-3 pb-4 scroll-hide">
          <PanelBody notifs={notifs} loading={loading} onClose={onClose} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function PanelHeader({
  counts, onClose,
}: {
  counts: { critical: number; warning: number; info: number };
  onClose: () => void;
}) {
  const total = counts.critical + counts.warning + counts.info;
  const hasCritical = counts.critical > 0;

  return (
    <div className="px-5 pt-4 pb-3 shrink-0" style={{ boxShadow: "inset 0 -1px 0 0 rgba(28,22,18,0.06)" }}>
      <div className="flex items-center gap-3">
        <div
          className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            background: hasCritical
              ? "linear-gradient(135deg, #962B30 0%, #6E1F23 100%)"
              : total > 0
                ? "linear-gradient(135deg, #B87333 0%, #8A5320 100%)"
                : "linear-gradient(135deg, #2F7D5C 0%, #1E5C42 100%)",
            color: "var(--color-bone-2)",
            boxShadow: "0 6px 14px -4px rgba(28,22,18,0.25), inset 0 0.5px 0 rgba(255,255,255,0.2)",
          }}
        >
          {total > 0
            ? <BellRing className="w-5 h-5" strokeWidth={2.2} />
            : <CheckCircle2 className="w-5 h-5" strokeWidth={2.2} />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[16px] font-display font-medium" style={{ letterSpacing: "-0.012em" }}>
            {total > 0 ? "Notifications" : "Tout est en ordre"}
          </div>
          <div className="text-[11.5px] mt-0.5 flex items-center gap-1.5 flex-wrap" style={{ color: "var(--color-stone-warm)" }}>
            {total > 0 ? (
              <>
                {counts.critical > 0 && (
                  <span className="font-semibold" style={{ color: "var(--color-oxblood)" }}>
                    {counts.critical} critique{counts.critical > 1 ? "s" : ""}
                  </span>
                )}
                {counts.critical > 0 && (counts.warning > 0 || counts.info > 0) && <span style={{ color: "var(--color-stone-muted)" }}>·</span>}
                {counts.warning > 0 && (
                  <span className="font-semibold" style={{ color: "var(--color-copper)" }}>
                    {counts.warning} à traiter
                  </span>
                )}
                {counts.warning > 0 && counts.info > 0 && <span style={{ color: "var(--color-stone-muted)" }}>·</span>}
                {counts.info > 0 && (
                  <span style={{ color: "#3B6AA0" }}>
                    {counts.info} info
                  </span>
                )}
              </>
            ) : (
              <span>Pas de notification pour le moment</span>
            )}
          </div>
        </div>
        <span
          aria-label="Mise à jour en direct"
          title="En direct"
          className="shrink-0 inline-flex items-center gap-1.5 px-2 py-1 rounded-full"
          style={{
            background: "rgba(47,125,92,0.10)",
            color: "var(--color-emerald)",
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{
              background: "var(--color-emerald)",
              animation: "live-pulse 1.8s ease-in-out infinite",
            }}
          />
          Live
        </span>
        <button
          onClick={onClose}
          aria-label="Fermer"
          className="w-9 h-9 rounded-xl flex items-center justify-center transition-colors shrink-0 md:hidden"
          style={{ background: "rgba(28,22,18,0.05)", color: "var(--color-ink)" }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function PanelBody({
  notifs, loading, onClose,
}: {
  notifs: AppNotification[];
  loading: boolean;
  onClose: () => void;
}) {
  if (loading && notifs.length === 0) {
    return (
      <div className="py-12 text-center">
        <Loader2 className="w-6 h-6 mx-auto animate-spin" style={{ color: "var(--color-stone-warm)" }} />
        <div className="text-xs mt-3" style={{ color: "var(--color-stone-warm)" }}>
          Chargement…
        </div>
      </div>
    );
  }

  if (notifs.length === 0) {
    return (
      <div className="py-12 text-center px-6">
        <div
          className="w-16 h-16 rounded-3xl mx-auto flex items-center justify-center mb-4"
          style={{ background: "rgba(85,107,47,0.12)", color: "var(--color-olive)" }}
        >
          <CheckCircle2 className="w-7 h-7" strokeWidth={2.2} />
        </div>
        <div className="text-[15px] font-display font-medium" style={{ letterSpacing: "-0.012em" }}>
          Aucune alerte
        </div>
        <p className="text-[12px] mt-1.5 max-w-xs mx-auto" style={{ color: "var(--color-stone-warm)" }}>
          Stocks, codes-barres, clôtures et chaîne NF525 : tout est sain.
        </p>
      </div>
    );
  }

  // Groupage par niveau
  const groups: { level: NotifLevel; items: AppNotification[] }[] = (["critical", "warning", "info"] as NotifLevel[])
    .map(level => ({ level, items: notifs.filter(n => n.level === level) }))
    .filter(g => g.items.length > 0);

  return (
    <div className="pt-3 space-y-4">
      {groups.map(g => (
        <section key={g.level}>
          <div
            className="px-2 mb-2 text-[10px] font-bold uppercase flex items-center gap-2"
            style={{ color: LEVEL_META[g.level].color, letterSpacing: "0.18em" }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: LEVEL_META[g.level].color }} />
            {LEVEL_META[g.level].label}
          </div>
          <div className="space-y-2">
            {g.items.map(n => (
              <NotifCard key={n.id} notif={n} onClose={onClose} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function NotifCard({ notif, onClose }: { notif: AppNotification; onClose: () => void }) {
  const Icon = ICONS[notif.icon] ?? AlertTriangle;
  const meta = LEVEL_META[notif.level];

  const inner = (
    <div
      className="rounded-2xl p-3.5 relative overflow-hidden transition-transform group"
      style={{
        background: "white",
        boxShadow: `0 1px 3px rgba(28,22,18,0.04), inset 0 0 0 1px ${meta.ring}`,
      }}
    >
      <div className="flex items-start gap-3">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          style={{ background: meta.bg, color: meta.color }}
        >
          <Icon className="w-4 h-4" strokeWidth={2.2} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-2">
            <div className="text-[13.5px] font-semibold font-display flex-1" style={{ letterSpacing: "-0.012em" }}>
              {notif.title}
            </div>
            {notif.badge && (
              <span
                className="text-[10px] font-bold tabular px-1.5 py-0.5 rounded-md shrink-0"
                style={{ background: meta.bg, color: meta.color, letterSpacing: 0 }}
              >
                {notif.badge}
              </span>
            )}
          </div>
          <p className="text-[11.5px] mt-1 leading-[1.45]" style={{ color: "var(--color-stone)" }}>
            {notif.detail}
          </p>
          {notif.href && (
            <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold" style={{ color: meta.color }}>
              Ouvrir
              <ArrowUpRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (notif.href) {
    return (
      <Link href={notif.href as never} onClick={onClose} className="block">
        {inner}
      </Link>
    );
  }
  return inner;
}
