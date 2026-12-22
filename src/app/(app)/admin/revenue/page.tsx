import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  ChevronLeft, CreditCard, Banknote, Wallet, TrendingUp, Receipt,
  type LucideIcon,
} from "lucide-react";
import { formatEUR } from "@/lib/vat";

type Preset = "today" | "week" | "month" | "30d" | "custom";

interface RangeResult {
  preset: Preset;
  from: Date;
  to: Date;
  fromISO: string;
  toISO: string;
  fromDay: string;
  toDay: string;
  label: string;
}

function startOfDay(d: Date) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function endOfDay(d: Date) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; }

function resolveRange(sp: { preset?: string; from?: string; to?: string }): RangeResult {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);

  let preset: Preset = (sp.preset as Preset) || "today";
  if (sp.from || sp.to) preset = "custom";

  let from: Date;
  let to: Date;
  let label: string;

  switch (preset) {
    case "week": {
      const day = (todayStart.getDay() + 6) % 7;
      from = new Date(todayStart);
      from.setDate(todayStart.getDate() - day);
      to = todayEnd;
      label = "Cette semaine";
      break;
    }
    case "month": {
      from = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
      to = todayEnd;
      label = "Ce mois";
      break;
    }
    case "30d": {
      from = new Date(todayStart);
      from.setDate(todayStart.getDate() - 29);
      to = todayEnd;
      label = "30 derniers jours";
      break;
    }
    case "custom": {
      from = sp.from ? startOfDay(new Date(sp.from)) : new Date(todayStart);
      to = sp.to ? endOfDay(new Date(sp.to)) : todayEnd;
      label = "Période personnalisée";
      break;
    }
    case "today":
    default:
      from = todayStart;
      to = todayEnd;
      label = "Aujourd'hui";
      preset = "today";
  }

  return {
    preset, from, to,
    fromISO: from.toISOString(),
    toISO: to.toISOString(),
    fromDay: from.toISOString().slice(0, 10),
    toDay: to.toISOString().slice(0, 10),
    label,
  };
}

type PaymentKey = "sumup" | "cash" | "other" | "unknown";

interface PaymentBucket {
  key: PaymentKey;
  label: string;
  icon: LucideIcon;
  gradient: string;
  total: number;
  count: number;
}

interface DailyRow {
  day: string;
  sumup: number;
  cash: number;
  other: number;
  total: number;
}

type OrderAggRow = {
  paid_at: string;
  payment_method: "sumup" | "cash" | "other" | null;
  total_ttc: number | string;
};

const PAYMENT_META: Record<PaymentKey, { label: string; icon: LucideIcon; gradient: string }> = {
  sumup: {
    label: "Carte (SumUp)",
    icon: CreditCard,
    gradient: "linear-gradient(135deg, #2F5D8A 0%, #4880B8 100%)",
  },
  cash: {
    label: "Espèces",
    icon: Banknote,
    gradient: "linear-gradient(135deg, #2F7D5C 0%, #7A9444 100%)",
  },
  other: {
    label: "Autre",
    icon: Wallet,
    gradient: "linear-gradient(135deg, #785186 0%, #9D74AD 100%)",
  },
  unknown: {
    label: "Non renseigné",
    icon: Wallet,
    gradient: "linear-gradient(135deg, #6B6058 0%, #948A82 100%)",
  },
};

export default async function AdminRevenuePage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string }>;
}) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (me?.role !== "owner") redirect("/");

  const { data: rawOrders } = await supabase
    .from("orders")
    .select("paid_at, payment_method, total_ttc")
    .eq("status", "paid")
    .gte("paid_at", range.fromISO)
    .lte("paid_at", range.toISO)
    .order("paid_at", { ascending: false });

  const orders = (rawOrders as OrderAggRow[] | null) || [];

  // Agrégat par méthode de paiement
  const byMethod = new Map<PaymentKey, { total: number; count: number }>();
  for (const o of orders) {
    const key: PaymentKey = (o.payment_method ?? "unknown") as PaymentKey;
    const cur = byMethod.get(key) || { total: 0, count: 0 };
    cur.total += Number(o.total_ttc);
    cur.count += 1;
    byMethod.set(key, cur);
  }

  // Ordre fixe pour affichage stable
  const order: PaymentKey[] = ["sumup", "cash", "other", "unknown"];
  const buckets: PaymentBucket[] = order
    .map(k => {
      const v = byMethod.get(k);
      if (!v) return null;
      return {
        key: k,
        label: PAYMENT_META[k].label,
        icon: PAYMENT_META[k].icon,
        gradient: PAYMENT_META[k].gradient,
        total: v.total,
        count: v.count,
      };
    })
    .filter((b): b is PaymentBucket => b !== null);

  const totalRevenue = buckets.reduce((s, b) => s + b.total, 0);
  const totalCount = buckets.reduce((s, b) => s + b.count, 0);
  const averageBasket = totalCount > 0 ? totalRevenue / totalCount : 0;

  // Aujourd'hui — pour la jauge "aujourd'hui dans le mois"
  const sumup = buckets.find(b => b.key === "sumup");
  const cash = buckets.find(b => b.key === "cash");

  // Détail par jour
  const dayMap = new Map<string, DailyRow>();
  for (const o of orders) {
    const day = o.paid_at.slice(0, 10);
    const row = dayMap.get(day) || { day, sumup: 0, cash: 0, other: 0, total: 0 };
    const amt = Number(o.total_ttc);
    if (o.payment_method === "sumup") row.sumup += amt;
    else if (o.payment_method === "cash") row.cash += amt;
    else row.other += amt;
    row.total += amt;
    dayMap.set(day, row);
  }
  const days = Array.from(dayMap.values()).sort((a, b) => b.day.localeCompare(a.day));

  return (
    <div>
      <header className="flex items-center gap-3 mb-7 md:mb-9">
        <Link href="/admin/reports" className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "rgba(28,22,18,0.06)" }}>
          <ChevronLeft className="w-4 h-4" />
        </Link>
        <div>
          <div className="eyebrow mb-1">{range.label}</div>
          <h1 className="text-3xl md:text-5xl font-display font-medium" style={{ letterSpacing: "-0.025em" }}>
            Chiffre d&apos;affaires
          </h1>
          <p className="mt-2 text-sm md:text-base" style={{ color: "var(--color-stone)" }}>
            Répartition encaissé carte / espèces sur la période.
          </p>
        </div>
      </header>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-4 -mx-6 px-6 md:-mx-0 md:px-0 md:flex-wrap scroll-hide">
        <PresetChip preset="today" current={range.preset} label="Aujourd'hui" />
        <PresetChip preset="week" current={range.preset} label="Cette semaine" />
        <PresetChip preset="month" current={range.preset} label="Ce mois" />
        <PresetChip preset="30d" current={range.preset} label="30 jours" />
      </div>

      <form className="mb-7 flex flex-wrap items-center gap-2" action="">
        <input type="hidden" name="preset" value="custom" />
        <input
          type="date" name="from" defaultValue={range.fromDay}
          className="input"
          style={{ width: "auto", height: 40, padding: "0 14px", fontSize: 13 }}
        />
        <span className="text-xs" style={{ color: "var(--color-stone)" }}>au</span>
        <input
          type="date" name="to" defaultValue={range.toDay}
          className="input"
          style={{ width: "auto", height: 40, padding: "0 14px", fontSize: 13 }}
        />
        <button type="submit" className="btn-ghost">Appliquer</button>
      </form>

      {/* ============================================================
          HERO — total + barre de répartition carte/espèces
          ============================================================ */}
      <section
        className="relative overflow-hidden rounded-3xl p-6 md:p-8 mb-6 md:mb-8"
        style={{
          background: "linear-gradient(135deg, #1C1612 0%, #2D2520 100%)",
          color: "var(--color-bone-2)",
          boxShadow: "0 20px 40px -16px rgba(28,22,18,0.45)",
        }}
      >
        {/* halo décoratif */}
        <div
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full pointer-events-none"
          style={{ background: "radial-gradient(circle, rgba(184,115,51,0.25) 0%, transparent 70%)" }}
        />
        <div
          className="absolute -bottom-24 -left-20 w-72 h-72 rounded-full pointer-events-none"
          style={{ background: "radial-gradient(circle, rgba(150,43,48,0.22) 0%, transparent 70%)" }}
        />

        <div className="relative">
          <div className="text-[11px] font-bold uppercase mb-3 opacity-70" style={{ letterSpacing: "0.18em" }}>
            Recette totale · {range.label.toLowerCase()}
          </div>
          <div className="flex items-baseline gap-3 flex-wrap">
            <div
              className="font-display tabular leading-none"
              style={{ fontSize: "clamp(40px, 8vw, 72px)", letterSpacing: "-0.03em" }}
            >
              {formatEUR(totalRevenue)}
            </div>
            <div className="text-sm opacity-70">
              {totalCount} ticket{totalCount > 1 ? "s" : ""} · panier moyen {formatEUR(averageBasket)}
            </div>
          </div>

          {/* Barre de répartition */}
          {totalRevenue > 0 && (
            <div className="mt-6 md:mt-8">
              <div
                className="h-3 rounded-full overflow-hidden flex"
                style={{ background: "rgba(245,239,227,0.1)" }}
              >
                {buckets.map(b => {
                  const pct = (b.total / totalRevenue) * 100;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={b.key}
                      className="h-full"
                      style={{ width: `${pct}%`, background: b.gradient }}
                      title={`${b.label} · ${formatEUR(b.total)}`}
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3.5 text-[12.5px]">
                {buckets.map(b => {
                  const pct = totalRevenue > 0 ? (b.total / totalRevenue) * 100 : 0;
                  return (
                    <div key={b.key} className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: b.gradient }} />
                      <span className="opacity-80">{b.label}</span>
                      <span className="font-semibold tabular">{pct.toFixed(1)}%</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ============================================================
          DUO — Carte vs Espèces (toujours affiché, même à 0)
          ============================================================ */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4 mb-8 md:mb-10">
        <PaymentCard
          icon={CreditCard}
          label="Carte (SumUp)"
          total={sumup?.total ?? 0}
          count={sumup?.count ?? 0}
          totalAll={totalRevenue}
          gradient="linear-gradient(135deg, #2F5D8A 0%, #4880B8 100%)"
        />
        <PaymentCard
          icon={Banknote}
          label="Espèces"
          total={cash?.total ?? 0}
          count={cash?.count ?? 0}
          totalAll={totalRevenue}
          gradient="linear-gradient(135deg, #2F7D5C 0%, #7A9444 100%)"
        />
        {buckets
          .filter(b => b.key !== "sumup" && b.key !== "cash")
          .map(b => (
            <PaymentCard
              key={b.key}
              icon={b.icon}
              label={b.label}
              total={b.total}
              count={b.count}
              totalAll={totalRevenue}
              gradient={b.gradient}
            />
          ))}
      </div>

      {/* ============================================================
          DÉTAIL PAR JOUR
          ============================================================ */}
      <section>
        <SectionHeader eyebrow="Chronologique" title="Détail par jour" />
        {days.length === 0 ? (
          <div className="surface py-12 px-6 text-center text-sm" style={{ color: "var(--color-stone)" }}>
            <TrendingUp className="w-9 h-9 mx-auto mb-3 opacity-30" />
            Aucune vente sur la période
          </div>
        ) : (
          <div className="space-y-2">
            {days.map(d => {
              const pctSumup = d.total > 0 ? (d.sumup / d.total) * 100 : 0;
              const pctCash = d.total > 0 ? (d.cash / d.total) * 100 : 0;
              const pctOther = d.total > 0 ? (d.other / d.total) * 100 : 0;
              return (
                <div key={d.day} className="surface px-4 py-3.5 md:px-5 md:py-4">
                  <div className="flex items-center justify-between gap-3 mb-2.5">
                    <div className="text-[14px] font-semibold font-display capitalize" style={{ letterSpacing: "-0.012em" }}>
                      {new Date(d.day).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
                    </div>
                    <div className="font-display font-semibold text-[16px] tabular shrink-0" style={{ letterSpacing: "-0.012em" }}>
                      {formatEUR(d.total)}
                    </div>
                  </div>

                  {/* Mini stacked bar */}
                  <div
                    className="h-1.5 rounded-full overflow-hidden flex mb-2"
                    style={{ background: "rgba(28,22,18,0.05)" }}
                  >
                    {pctSumup > 0 && <div style={{ width: `${pctSumup}%`, background: "linear-gradient(90deg, #2F5D8A 0%, #4880B8 100%)" }} />}
                    {pctCash > 0 && <div style={{ width: `${pctCash}%`, background: "linear-gradient(90deg, #2F7D5C 0%, #7A9444 100%)" }} />}
                    {pctOther > 0 && <div style={{ width: `${pctOther}%`, background: "linear-gradient(90deg, #785186 0%, #9D74AD 100%)" }} />}
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]" style={{ color: "var(--color-stone)" }}>
                    {d.sumup > 0 && (
                      <span className="inline-flex items-center gap-1.5">
                        <CreditCard className="w-3 h-3" style={{ color: "#4880B8" }} />
                        {formatEUR(d.sumup)}
                      </span>
                    )}
                    {d.cash > 0 && (
                      <span className="inline-flex items-center gap-1.5">
                        <Banknote className="w-3 h-3" style={{ color: "#7A9444" }} />
                        {formatEUR(d.cash)}
                      </span>
                    )}
                    {d.other > 0 && (
                      <span className="inline-flex items-center gap-1.5">
                        <Wallet className="w-3 h-3" style={{ color: "#9D74AD" }} />
                        {formatEUR(d.other)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/* ============================================================================
   Sous-composants
   ========================================================================== */

function PaymentCard({
  icon: Icon, label, total, count, totalAll, gradient,
}: {
  icon: LucideIcon;
  label: string;
  total: number;
  count: number;
  totalAll: number;
  gradient: string;
}) {
  const pct = totalAll > 0 ? (total / totalAll) * 100 : 0;
  const avg = count > 0 ? total / count : 0;

  return (
    <div
      className="relative overflow-hidden rounded-2xl p-5 md:p-6"
      style={{
        background: gradient,
        color: "var(--color-bone-2)",
        boxShadow: "0 10px 24px -10px rgba(28,22,18,0.4)",
      }}
    >
      <div
        className="absolute -top-10 -right-10 w-32 h-32 rounded-full pointer-events-none"
        style={{ background: "radial-gradient(circle, rgba(255,255,255,0.18) 0%, transparent 70%)" }}
      />
      <div className="relative">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{ background: "rgba(255,255,255,0.18)" }}
            >
              <Icon className="w-[18px] h-[18px]" strokeWidth={2.2} />
            </div>
            <div className="text-[13px] font-bold uppercase opacity-90" style={{ letterSpacing: "0.12em" }}>
              {label}
            </div>
          </div>
          {totalAll > 0 && (
            <div
              className="text-[11px] font-bold tabular rounded-full px-2.5 py-1"
              style={{ background: "rgba(255,255,255,0.18)" }}
            >
              {pct.toFixed(1)}%
            </div>
          )}
        </div>

        <div
          className="font-display tabular leading-none mt-3"
          style={{ fontSize: "clamp(30px, 5vw, 44px)", letterSpacing: "-0.025em" }}
        >
          {formatEUR(total)}
        </div>

        <div className="mt-3 flex items-baseline gap-2 text-[12px] opacity-85">
          <Receipt className="w-3.5 h-3.5" />
          <span>
            {count} ticket{count > 1 ? "s" : ""}
          </span>
          {count > 0 && (
            <>
              <span className="opacity-60">·</span>
              <span>panier {formatEUR(avg)}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function PresetChip({ preset, current, label }: { preset: Preset; current: Preset; label: string }) {
  const active = preset === current;
  return (
    <Link
      href={`/admin/revenue?preset=${preset}` as never}
      className="px-3.5 py-2 rounded-full text-[12.5px] font-semibold whitespace-nowrap transition-colors"
      style={{
        background: active ? "var(--color-ink)" : "white",
        color: active ? "var(--color-bone-2)" : "var(--color-ink)",
        boxShadow: active ? "0 4px 12px -4px rgba(28,22,18,0.3)" : "var(--shadow-soft)",
        letterSpacing: "-0.005em",
      }}
    >
      {label}
    </Link>
  );
}

function SectionHeader({ eyebrow, title }: { eyebrow?: string; title: string }) {
  return (
    <div className="mb-4 md:mb-5">
      {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
      <h2 className="text-lg md:text-2xl font-display font-medium" style={{ letterSpacing: "-0.018em" }}>
        {title}
      </h2>
    </div>
  );
}
