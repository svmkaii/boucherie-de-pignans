"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  useCallback, useEffect, useMemo, useRef, useState, useTransition,
} from "react";
import {
  Search, Receipt, Clock, ArrowUpRight, User, Filter, X, Check, AlertCircle,
  Banknote, CreditCard, Coins, SlidersHorizontal, Calendar, ChevronDown,
  CircleSlash2, RotateCcw, FileX, Sparkles, Inbox, type LucideIcon,
} from "lucide-react";
import { formatEUR } from "@/lib/vat";
import type { Order, OrderStatus, PaymentMethod } from "@/lib/types";

/* ============================================================================
   Types
   ========================================================================== */

export interface OrderRow extends Order {
  order_items: { id: string }[];
  profiles: { full_name: string; role: string } | { full_name: string; role: string }[] | null;
}

export interface CashierOption {
  id: string;
  full_name: string;
  role: string;
}

export interface OrdersFilters {
  q: string;
  status: OrderStatus | null;
  period: "today" | "7d" | "30d" | "all" | "custom";
  from: string;
  to: string;
  cashier: string; // empty | id | "moi"
  payment: PaymentMethod | null;
}

export interface StatusCounts {
  all: number;
  paid: number;
  awaiting_payment: number;
  cancelled: number;
  failed: number;
  refunded: number;
  draft: number;
}

/* ============================================================================
   Status meta — couleurs + libellés
   ========================================================================== */

interface StatusMeta {
  label: string;
  short: string;
  color: string;
  bg: string;
  icon: LucideIcon;
}

const STATUS_META: Record<OrderStatus, StatusMeta> = {
  paid: {
    label: "Encaissés",
    short: "Payé",
    color: "#556B2F",
    bg: "rgba(85,107,47,0.10)",
    icon: Check,
  },
  awaiting_payment: {
    label: "En attente",
    short: "En attente",
    color: "#B87333",
    bg: "rgba(184,115,51,0.12)",
    icon: Clock,
  },
  cancelled: {
    label: "Annulés",
    short: "Annulé",
    color: "#8B7E6E",
    bg: "rgba(139,126,110,0.14)",
    icon: CircleSlash2,
  },
  failed: {
    label: "Échec",
    short: "Échec",
    color: "#962B30",
    bg: "rgba(150,43,48,0.10)",
    icon: AlertCircle,
  },
  refunded: {
    label: "Remboursés",
    short: "Remboursé",
    color: "#785186",
    bg: "rgba(120,81,134,0.12)",
    icon: RotateCcw,
  },
  draft: {
    label: "Brouillons",
    short: "Brouillon",
    color: "#8B7E6E",
    bg: "rgba(139,126,110,0.10)",
    icon: FileX,
  },
};

const PERIOD_LABELS: Record<OrdersFilters["period"], string> = {
  today: "Aujourd'hui",
  "7d": "7 jours",
  "30d": "30 jours",
  all: "Tout",
  custom: "Personnalisé",
};

const PAYMENT_META: Record<PaymentMethod, { label: string; icon: LucideIcon; color: string }> = {
  cash: { label: "Espèces", icon: Banknote, color: "#556B2F" },
  sumup: { label: "SumUp", icon: CreditCard, color: "#3B6AA0" },
  other: { label: "Autre", icon: Coins, color: "#6B5F52" },
};

/* ============================================================================
   Helpers
   ========================================================================== */

function buildHref(filters: Partial<OrdersFilters>): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.period && filters.period !== "30d") params.set("period", filters.period);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.cashier) params.set("cashier", filters.cashier);
  if (filters.payment) params.set("payment", filters.payment);
  const qs = params.toString();
  return qs ? `/orders?${qs}` : "/orders";
}

function dayKey(d: Date): { key: string; label: string } {
  const today = new Date();
  const yest = new Date(); yest.setDate(today.getDate() - 1);
  const isToday = d.toDateString() === today.toDateString();
  const isYest = d.toDateString() === yest.toDateString();
  if (isToday) return { key: `0-${d.toDateString()}`, label: "Aujourd'hui" };
  if (isYest) return { key: `1-${d.toDateString()}`, label: "Hier" };
  return {
    key: `2-${d.toDateString()}`,
    label: d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }),
  };
}

/* ============================================================================
   Main View
   ========================================================================== */

export function OrdersView({
  list,
  cashiers,
  currentUserId,
  filters,
  counts,
  totalRevenuePaid,
}: {
  list: OrderRow[];
  cashiers: CashierOption[];
  currentUserId: string | null;
  filters: OrdersFilters;
  counts: StatusCounts;
  totalRevenuePaid: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();

  // Local search state (debounced → URL)
  const [searchValue, setSearchValue] = useState(filters.q);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { setSearchValue(filters.q); }, [filters.q]);

  // Filters panel
  const [filtersOpen, setFiltersOpen] = useState(false);

  const setFilter = useCallback(
    (patch: Partial<OrdersFilters>) => {
      const next: OrdersFilters = { ...filters, ...patch };
      const href = buildHref(next);
      startTransition(() => router.replace(href as never));
    },
    [filters, router]
  );

  const onSearchChange = useCallback((v: string) => {
    setSearchValue(v);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setFilter({ q: v.trim() });
    }, 280);
  }, [setFilter]);

  const onSearchClear = useCallback(() => {
    setSearchValue("");
    if (searchTimer.current) clearTimeout(searchTimer.current);
    setFilter({ q: "" });
  }, [setFilter]);

  const onResetAll = useCallback(() => {
    setSearchValue("");
    startTransition(() => router.replace(pathname as never));
  }, [pathname, router]);

  // Group orders by day
  const grouped = useMemo(() => {
    const m = new Map<string, { label: string; items: OrderRow[] }>();
    list.forEach((o) => {
      const { key, label } = dayKey(new Date(o.created_at));
      if (!m.has(key)) m.set(key, { label, items: [] });
      m.get(key)!.items.push(o);
    });
    return Array.from(m.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, v]) => ({ key, label: v.label, items: v.items }));
  }, [list]);

  const totalAll = useMemo(
    () => list.reduce((s, o) => s + Number(o.total_ttc), 0),
    [list]
  );

  const selectedCashier = filters.cashier
    ? filters.cashier === "moi"
      ? cashiers.find((c) => c.id === currentUserId)
      : cashiers.find((c) => c.id === filters.cashier)
    : null;

  const hasAnyFilter =
    !!filters.q ||
    !!filters.status ||
    filters.period !== "30d" ||
    !!filters.from ||
    !!filters.to ||
    !!filters.cashier ||
    !!filters.payment;

  const periodLabel = PERIOD_LABELS[filters.period];

  /* =================== Header =================== */
  return (
    <div className="animate-fade-up">
      <header className="mb-6 md:mb-8">
        <div className="eyebrow mb-2">Historique</div>
        <h1
          className="text-4xl md:text-6xl font-display leading-[0.95]"
          style={{ letterSpacing: "-0.025em" }}
        >
          Tickets{" "}
          <em className="display-italic" style={{ color: "var(--color-oxblood)" }}>
            de caisse.
          </em>
        </h1>
        <p
          className="mt-3 text-sm md:text-base max-w-md"
          style={{ color: "var(--color-stone)" }}
        >
          {counts.all} ticket{counts.all > 1 ? "s" : ""} sur la période · {periodLabel.toLowerCase()}
          {selectedCashier && (
            <> · <span className="font-medium" style={{ color: "var(--color-ink)" }}>
              {selectedCashier.full_name}
            </span></>
          )}
        </p>
      </header>

      {/* =================== Stats tiles (filtre par statut) =================== */}
      <div
        className="grid grid-cols-2 md:grid-cols-4 gap-2.5 md:gap-3 mb-5 md:mb-7"
        role="group"
        aria-label="Filtrer par statut"
      >
        <StatTile
          label="Tickets"
          value={counts.all}
          icon={Receipt}
          accent="#1C1612"
          bg="rgba(28,22,18,0.06)"
          active={!filters.status}
          onClick={() => setFilter({ status: null })}
          ariaLabel="Voir tous les tickets"
        />
        <StatTile
          label="Encaissés"
          value={counts.paid}
          icon={Check}
          accent="#556B2F"
          bg="rgba(85,107,47,0.12)"
          active={filters.status === "paid"}
          onClick={() => setFilter({ status: filters.status === "paid" ? null : "paid" })}
          ariaLabel="Filtrer : tickets encaissés"
        />
        <StatTile
          label="En attente"
          value={counts.awaiting_payment}
          icon={Clock}
          accent="#B87333"
          bg="rgba(184,115,51,0.14)"
          active={filters.status === "awaiting_payment"}
          pulse={counts.awaiting_payment > 0}
          onClick={() => setFilter({ status: filters.status === "awaiting_payment" ? null : "awaiting_payment" })}
          ariaLabel="Filtrer : tickets en attente de paiement"
        />
        <StatTile
          label="Recettes"
          value={null}
          subValue={formatEUR(totalRevenuePaid)}
          icon={Sparkles}
          accent="#962B30"
          bg="rgba(150,43,48,0.10)"
          muted={totalRevenuePaid === 0}
          ariaLabel={`Total des recettes encaissées : ${formatEUR(totalRevenuePaid)}`}
        />
      </div>

      {/* Statuts secondaires (annulés / remboursés / échecs) — visibles seulement s'il y en a */}
      {(counts.cancelled + counts.refunded + counts.failed + counts.draft) > 0 && (
        <div className="flex flex-wrap gap-2 mb-5">
          {(["cancelled", "refunded", "failed", "draft"] as OrderStatus[]).map((st) => {
            const n = counts[st];
            if (n === 0) return null;
            const meta = STATUS_META[st];
            const active = filters.status === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setFilter({ status: active ? null : st })}
                aria-pressed={active}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bone)]"
                style={{
                  background: active ? meta.color : "white",
                  color: active ? "white" : meta.color,
                  boxShadow: active ? `0 4px 12px -4px ${meta.color}66` : "var(--shadow-soft)",
                  letterSpacing: "-0.005em",
                }}
              >
                <meta.icon className="w-3.5 h-3.5" />
                {meta.label}
                <span
                  className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-1.5 rounded-full text-[10.5px] font-bold tabular"
                  style={{
                    background: active ? "rgba(255,255,255,0.22)" : meta.bg,
                    color: active ? "white" : meta.color,
                  }}
                >
                  {n}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* =================== Search + Filters toggle =================== */}
      <div className="flex gap-2 md:gap-3 mb-3.5 md:mb-4 md:max-w-3xl">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: "var(--color-stone-warm)" }}
          />
          <input
            type="search"
            inputMode="search"
            autoComplete="off"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Numéro de ticket, réf. SumUp…"
            aria-label="Rechercher un ticket"
            className="input pl-11 pr-10"
          />
          {searchValue && (
            <button
              type="button"
              onClick={onSearchClear}
              aria-label="Effacer la recherche"
              className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ink)]"
              style={{ background: "rgba(28,22,18,0.06)" }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          aria-controls="orders-filters-panel"
          className="h-[52px] px-4 md:px-5 rounded-[14px] inline-flex items-center gap-2 text-sm font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ink)]"
          style={{
            background: filtersOpen || hasAnyFilter ? "var(--color-ink)" : "white",
            color: filtersOpen || hasAnyFilter ? "var(--color-bone-2)" : "var(--color-ink)",
            boxShadow: filtersOpen || hasAnyFilter ? "var(--shadow-ink-cta)" : "var(--shadow-soft)",
          }}
        >
          <SlidersHorizontal className="w-4 h-4" strokeWidth={2.2} />
          <span className="hidden md:inline">Filtres</span>
          {hasAnyFilter && (
            <span
              className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1.5 rounded-full text-[10.5px] font-bold tabular"
              style={{
                background: filtersOpen || hasAnyFilter ? "rgba(245,239,227,0.20)" : "var(--color-ink)",
                color: filtersOpen || hasAnyFilter ? "var(--color-bone-2)" : "var(--color-bone-2)",
              }}
              aria-label="Filtres actifs"
            >
              {countActiveFilters(filters)}
            </span>
          )}
        </button>
      </div>

      {/* =================== Active filters bar =================== */}
      {hasAnyFilter && (
        <div className="flex flex-wrap gap-1.5 mb-5 items-center" role="group" aria-label="Filtres actifs">
          {filters.q && (
            <ActiveChip label={`"${filters.q}"`} onRemove={() => { setSearchValue(""); setFilter({ q: "" }); }} />
          )}
          {filters.status && (
            <ActiveChip
              label={STATUS_META[filters.status].label}
              color={STATUS_META[filters.status].color}
              onRemove={() => setFilter({ status: null })}
            />
          )}
          {filters.period !== "30d" && (
            <ActiveChip
              icon={Calendar}
              label={
                filters.period === "custom" && (filters.from || filters.to)
                  ? `${filters.from || "…"} → ${filters.to || "…"}`
                  : PERIOD_LABELS[filters.period]
              }
              onRemove={() => setFilter({ period: "30d", from: "", to: "" })}
            />
          )}
          {filters.payment && (
            <ActiveChip
              icon={PAYMENT_META[filters.payment].icon}
              label={PAYMENT_META[filters.payment].label}
              color={PAYMENT_META[filters.payment].color}
              onRemove={() => setFilter({ payment: null })}
            />
          )}
          {selectedCashier && (
            <ActiveChip
              icon={User}
              label={selectedCashier.full_name}
              onRemove={() => setFilter({ cashier: "" })}
            />
          )}
          <button
            type="button"
            onClick={onResetAll}
            className="ml-1 text-xs font-semibold underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
            style={{ color: "var(--color-stone)" }}
          >
            Tout réinitialiser
          </button>
        </div>
      )}

      {/* =================== Filters panel (expanded) =================== */}
      {filtersOpen && (
        <FiltersPanel
          filters={filters}
          cashiers={cashiers}
          currentUserId={currentUserId}
          onChange={setFilter}
          onClose={() => setFiltersOpen(false)}
        />
      )}

      {/* =================== Liste tickets =================== */}
      {list.length === 0 ? (
        <EmptyState hasFilters={hasAnyFilter} onReset={onResetAll} q={filters.q} />
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-3 mb-3 mt-1 px-1">
            <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--color-stone-warm)", letterSpacing: "0.14em" }}>
              {list.length} résultat{list.length > 1 ? "s" : ""}
              {list.length === 200 && <span className="ml-1" style={{ color: "var(--color-copper)" }}>· 200 max</span>}
            </div>
            <div className="text-xs" style={{ color: "var(--color-stone)" }}>
              <span className="font-display tabular text-[15px]" style={{ color: "var(--color-ink)", letterSpacing: "-0.012em" }}>
                {formatEUR(totalAll)}
              </span>
              <span className="ml-1.5" style={{ color: "var(--color-stone-warm)" }}>affiché</span>
            </div>
          </div>

          {grouped.map(({ key, label, items }) => {
            const dayTotal = items.reduce((s, o) => s + Number(o.total_ttc), 0);
            return (
              <section key={key} className="mb-8 md:mb-10" aria-labelledby={`day-${key}`}>
                <div className="flex items-baseline gap-3 mb-3.5 md:mb-4 px-1">
                  <h3
                    id={`day-${key}`}
                    className="font-display text-xl md:text-2xl capitalize"
                    style={{ letterSpacing: "-0.018em" }}
                  >
                    {label}
                  </h3>
                  <div className="hairline flex-1 self-center" />
                  <div className="text-xs flex items-baseline gap-2">
                    <span style={{ color: "var(--color-stone)" }}>
                      {items.length} ticket{items.length > 1 ? "s" : ""}
                    </span>
                    <span style={{ color: "var(--color-stone-muted)" }}>·</span>
                    <span className="font-display tabular text-[15px]" style={{ letterSpacing: "-0.012em" }}>
                      {formatEUR(dayTotal)}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                  {items.map((o) => (
                    <TicketCard key={o.id} order={o} />
                  ))}
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

/* ============================================================================
   Sub-components
   ========================================================================== */

function countActiveFilters(f: OrdersFilters): number {
  let n = 0;
  if (f.q) n++;
  if (f.status) n++;
  if (f.period !== "30d") n++;
  if (f.cashier) n++;
  if (f.payment) n++;
  return n;
}

function StatTile({
  label, value, subValue, icon: Icon, accent, bg,
  active = false, onClick, ariaLabel, muted = false, pulse = false,
}: {
  label: string;
  value: number | null;
  subValue?: string;
  icon: LucideIcon;
  accent: string;
  bg: string;
  active?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
  muted?: boolean;
  pulse?: boolean;
}) {
  const interactive = !!onClick;
  const Tag = interactive ? "button" : "div";
  return (
    <Tag
      type={interactive ? "button" : undefined}
      onClick={onClick}
      aria-pressed={interactive ? active : undefined}
      aria-label={ariaLabel}
      className={`surface relative overflow-hidden p-3.5 md:p-4 flex items-center gap-3 text-left transition-all ${
        interactive ? "active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bone)]" : ""
      }`}
      style={{
        opacity: muted ? 0.6 : 1,
        background: active ? accent : "white",
        color: active ? "white" : "var(--color-ink)",
        boxShadow: active ? `0 12px 28px -10px ${accent}80` : "var(--shadow-soft)",
        // Focus ring couleur
        ...(interactive ? { ["--tw-ring-color" as never]: accent } : {}),
      }}
    >
      {!active && (
        <div
          className="absolute -top-6 -right-6 w-20 h-20 rounded-full pointer-events-none opacity-80"
          style={{ background: `radial-gradient(circle, ${bg} 0%, transparent 70%)` }}
        />
      )}
      <div
        className="w-10 h-10 md:w-11 md:h-11 rounded-xl flex items-center justify-center shrink-0 relative"
        style={{
          background: active ? "rgba(255,255,255,0.18)" : bg,
          color: active ? "white" : accent,
          boxShadow: active ? "inset 0 0 0 0.5px rgba(255,255,255,0.22)" : `inset 0 0 0 0.5px ${accent}1F`,
        }}
      >
        <Icon className="w-[18px] h-[18px]" strokeWidth={2} />
        {pulse && !active && (
          <>
            <span
              className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full"
              style={{ background: accent, boxShadow: "0 0 0 2px white" }}
              aria-hidden
            />
            <span
              className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ticket-pulse-ring pointer-events-none"
              style={{ background: accent }}
              aria-hidden
            />
          </>
        )}
      </div>
      <div className="relative min-w-0 flex-1">
        <div
          className="text-[10px] font-bold uppercase truncate"
          style={{
            color: active ? "rgba(255,255,255,0.78)" : "var(--color-stone-warm)",
            letterSpacing: "0.16em",
          }}
        >
          {label}
        </div>
        {value !== null ? (
          <div
            className="font-display tabular leading-none mt-1"
            style={{ fontSize: 24, letterSpacing: "-0.02em" }}
          >
            {value}
          </div>
        ) : (
          <div
            className="font-display tabular leading-none mt-1 truncate"
            style={{ fontSize: 18, letterSpacing: "-0.018em" }}
          >
            {subValue}
          </div>
        )}
      </div>
    </Tag>
  );
}

function ActiveChip({
  label, icon: Icon, color, onRemove,
}: {
  label: string;
  icon?: LucideIcon;
  color?: string;
  onRemove: () => void;
}) {
  const c = color ?? "#1C1612";
  return (
    <span
      className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-full text-[12px] font-semibold"
      style={{
        background: "white",
        color: c,
        boxShadow: `var(--shadow-soft), inset 0 0 0 1px ${c}22`,
      }}
    >
      {Icon && <Icon className="w-3 h-3" />}
      <span className="truncate max-w-[180px]">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Retirer le filtre ${label}`}
        className="w-5 h-5 rounded-full inline-flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2"
        style={{
          background: `${c}14`,
          color: c,
          ["--tw-ring-color" as never]: c,
        }}
      >
        <X className="w-3 h-3" />
      </button>
    </span>
  );
}

/* ============================================================================
   FiltersPanel — panneau dépliable (période, paiement, caissier)
   ========================================================================== */

function FiltersPanel({
  filters, cashiers, currentUserId, onChange, onClose,
}: {
  filters: OrdersFilters;
  cashiers: CashierOption[];
  currentUserId: string | null;
  onChange: (patch: Partial<OrdersFilters>) => void;
  onClose: () => void;
}) {
  // Custom date local state — n'envoie qu'au blur ou Enter
  const [fromLocal, setFromLocal] = useState(filters.from);
  const [toLocal, setToLocal] = useState(filters.to);
  useEffect(() => { setFromLocal(filters.from); }, [filters.from]);
  useEffect(() => { setToLocal(filters.to); }, [filters.to]);

  function applyCustomDates() {
    onChange({ period: "custom", from: fromLocal, to: toLocal });
  }

  // Affichage caissiers : limite raisonnable
  const me = cashiers.find((c) => c.id === currentUserId);
  const others = cashiers.filter((c) => c.id !== currentUserId);

  return (
    <div
      id="orders-filters-panel"
      className="surface p-4 md:p-5 mb-5 animate-fade-up"
      role="region"
      aria-label="Filtres avancés"
    >
      {/* === Période === */}
      <FieldGroup label="Période" icon={Calendar}>
        <div className="flex flex-wrap gap-1.5">
          {(["today", "7d", "30d", "all"] as const).map((p) => (
            <PillButton
              key={p}
              active={filters.period === p && !filters.from && !filters.to}
              onClick={() => onChange({ period: p, from: "", to: "" })}
              label={PERIOD_LABELS[p]}
            />
          ))}
          <PillButton
            active={filters.period === "custom"}
            onClick={() => onChange({ period: "custom" })}
            label="Personnalisé"
            icon={ChevronDown}
          />
        </div>

        {filters.period === "custom" && (
          <div className="mt-3 grid grid-cols-2 gap-2 max-w-md">
            <DateField
              label="Du"
              value={fromLocal}
              onChange={setFromLocal}
              onCommit={applyCustomDates}
            />
            <DateField
              label="Au"
              value={toLocal}
              onChange={setToLocal}
              onCommit={applyCustomDates}
            />
          </div>
        )}
      </FieldGroup>

      {/* === Paiement === */}
      <FieldGroup label="Mode de paiement" icon={CreditCard}>
        <div className="flex flex-wrap gap-1.5">
          <PillButton
            active={!filters.payment}
            onClick={() => onChange({ payment: null })}
            label="Tous"
          />
          {(["cash", "sumup", "other"] as PaymentMethod[]).map((p) => {
            const meta = PAYMENT_META[p];
            return (
              <PillButton
                key={p}
                active={filters.payment === p}
                onClick={() => onChange({ payment: filters.payment === p ? null : p })}
                label={meta.label}
                icon={meta.icon}
                accent={meta.color}
              />
            );
          })}
        </div>
      </FieldGroup>

      {/* === Caissier === */}
      {cashiers.length > 1 && (
        <FieldGroup label="Caissier" icon={User}>
          <div className="flex flex-wrap gap-1.5">
            <PillButton
              active={!filters.cashier}
              onClick={() => onChange({ cashier: "" })}
              label="Tous"
            />
            {me && (
              <PillButton
                active={filters.cashier === "moi" || filters.cashier === me.id}
                onClick={() => onChange({ cashier: filters.cashier === "moi" ? "" : "moi" })}
                label="Moi"
              />
            )}
            {others.map((c) => (
              <PillButton
                key={c.id}
                active={filters.cashier === c.id}
                onClick={() => onChange({ cashier: filters.cashier === c.id ? "" : c.id })}
                label={c.full_name}
                badge={c.role === "owner" ? "Gérant" : undefined}
              />
            ))}
          </div>
        </FieldGroup>
      )}

      <div className="flex justify-end mt-1">
        <button
          type="button"
          onClick={onClose}
          className="btn-ghost"
        >
          Fermer
        </button>
      </div>
    </div>
  );
}

function FieldGroup({
  label, icon: Icon, children,
}: {
  label: string;
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4 last:mb-1.5">
      <div className="flex items-center gap-1.5 mb-2">
        <Icon className="w-3.5 h-3.5" style={{ color: "var(--color-stone-warm)" }} />
        <span
          className="text-[10.5px] font-bold uppercase"
          style={{ color: "var(--color-stone-warm)", letterSpacing: "0.16em" }}
        >
          {label}
        </span>
      </div>
      {children}
    </div>
  );
}

function PillButton({
  active, onClick, label, icon: Icon, badge, accent,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon?: LucideIcon;
  badge?: string;
  accent?: string;
}) {
  const c = accent ?? "#1C1612";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bone)]"
      style={{
        background: active ? c : "white",
        color: active ? "white" : "var(--color-ink)",
        boxShadow: active ? `0 4px 12px -4px ${c}55` : "var(--shadow-soft)",
        letterSpacing: "-0.005em",
        ["--tw-ring-color" as never]: c,
      }}
    >
      {Icon && <Icon className="w-3.5 h-3.5" />}
      {label}
      {badge && (
        <span
          className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded"
          style={{
            background: active ? "rgba(255,255,255,0.20)" : "rgba(184,115,51,0.12)",
            color: active ? "white" : "var(--color-copper)",
            letterSpacing: "0.08em",
          }}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

function DateField({
  label, value, onChange, onCommit,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onCommit: () => void;
}) {
  return (
    <label className="block">
      <span
        className="text-[10px] font-bold uppercase mb-1 block"
        style={{ color: "var(--color-stone-warm)", letterSpacing: "0.14em" }}
      >
        {label}
      </span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onCommit(); } }}
        className="input h-11 text-sm"
      />
    </label>
  );
}

/* ============================================================================
   TicketCard
   ========================================================================== */

function TicketCard({ order }: { order: OrderRow }) {
  const profileObj = Array.isArray(order.profiles) ? order.profiles[0] : order.profiles;
  const cashierName = profileObj?.full_name;
  const meta = STATUS_META[order.status as OrderStatus] ?? STATUS_META.draft;
  const Icon = meta.icon;
  const payment = order.payment_method ? PAYMENT_META[order.payment_method] : null;
  const Pay = payment?.icon;
  const itemsCount = order.order_items?.length || 0;
  const isAwaiting = order.status === "awaiting_payment";

  return (
    <Link
      href={`/orders/${order.id}` as never}
      className="surface flex items-center gap-3 md:gap-3.5 px-3.5 md:px-4 py-3 md:py-3.5 group transition-all hover:bg-[rgba(245,239,227,0.4)] hover:shadow-[var(--shadow-raised)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ink)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bone)] relative overflow-hidden"
      aria-label={`Ticket ${order.code}, ${meta.short}, ${formatEUR(Number(order.total_ttc))}`}
    >
      {/* Subtle status edge accent */}
      <div
        className="absolute left-0 top-0 bottom-0 w-[3px] rounded-full"
        style={{ background: meta.color, opacity: isAwaiting ? 0.85 : 0.35 }}
        aria-hidden
      />
      <div
        className="w-10 h-10 md:w-11 md:h-11 rounded-xl flex items-center justify-center shrink-0 relative"
        style={{
          background: meta.bg,
          color: meta.color,
          boxShadow: `inset 0 0 0 0.5px ${meta.color}22`,
        }}
      >
        <Icon className="w-4 h-4 md:w-[18px] md:h-[18px]" strokeWidth={2.2} />
        {isAwaiting && (
          <>
            <span
              className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full"
              style={{ background: meta.color, boxShadow: "0 0 0 2px white" }}
              aria-hidden
            />
            <span
              className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ticket-pulse-ring pointer-events-none"
              style={{ background: meta.color }}
              aria-hidden
            />
          </>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="text-sm font-semibold font-display truncate"
            style={{ letterSpacing: "-0.01em" }}
          >
            {order.code}
          </span>
          <span
            className="text-[9.5px] font-bold uppercase shrink-0 px-1.5 py-0.5 rounded"
            style={{
              background: meta.bg,
              color: meta.color,
              letterSpacing: "0.08em",
            }}
          >
            {meta.short}
          </span>
        </div>
        <div
          className="text-[11.5px] flex items-center gap-1.5 mt-0.5 flex-wrap"
          style={{ color: "var(--color-stone)" }}
        >
          <Clock className="w-3 h-3" />
          <span className="tabular">
            {new Date(order.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
          </span>
          <span style={{ color: "var(--color-stone-muted)" }}>·</span>
          <span>{itemsCount} article{itemsCount > 1 ? "s" : ""}</span>
          {Pay && payment && (
            <>
              <span style={{ color: "var(--color-stone-muted)" }}>·</span>
              <span className="inline-flex items-center gap-1" style={{ color: payment.color }}>
                <Pay className="w-3 h-3" />
                {payment.label}
              </span>
            </>
          )}
          {cashierName && (
            <>
              <span style={{ color: "var(--color-stone-muted)" }}>·</span>
              <span className="inline-flex items-center gap-1 truncate">
                <User className="w-3 h-3" />
                {cashierName}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="text-right shrink-0">
        <div className="font-semibold tabular text-[15px] md:text-[16px]">
          {formatEUR(Number(order.total_ttc))}
        </div>
      </div>
      <ArrowUpRight
        className="w-3.5 h-3.5 shrink-0 hidden md:block transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
        style={{ color: "var(--color-stone-muted)" }}
        aria-hidden
      />
    </Link>
  );
}

/* ============================================================================
   Empty state
   ========================================================================== */

function EmptyState({
  hasFilters, onReset, q,
}: {
  hasFilters: boolean;
  onReset: () => void;
  q: string;
}) {
  return (
    <div
      className="surface py-14 md:py-20 px-6 text-center animate-fade-up"
      style={{ color: "var(--color-stone)" }}
    >
      <div
        className="w-14 h-14 mx-auto mb-4 rounded-2xl flex items-center justify-center"
        style={{
          background: hasFilters ? "rgba(184,115,51,0.10)" : "rgba(28,22,18,0.05)",
          color: hasFilters ? "var(--color-copper)" : "var(--color-stone-warm)",
        }}
      >
        {hasFilters ? <Filter className="w-6 h-6" /> : <Inbox className="w-6 h-6" />}
      </div>
      <div className="text-base font-display" style={{ color: "var(--color-ink)", letterSpacing: "-0.012em" }}>
        {hasFilters
          ? q ? "Aucun ticket pour cette recherche" : "Aucun ticket avec ces filtres"
          : "Aucun ticket archivé"}
      </div>
      <div className="text-sm mt-1.5 max-w-sm mx-auto">
        {hasFilters
          ? "Essayez d'élargir la période ou de retirer un filtre."
          : "Les tickets payés apparaîtront ici dès la première vente."}
      </div>
      {hasFilters && (
        <button
          type="button"
          onClick={onReset}
          className="mt-5 btn-secondary"
        >
          <RotateCcw className="w-4 h-4" />
          Réinitialiser les filtres
        </button>
      )}
    </div>
  );
}
