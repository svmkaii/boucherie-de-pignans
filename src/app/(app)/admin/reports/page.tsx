import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { TrendingUp, FileText, ChevronLeft, Receipt, Users, Crown, type LucideIcon } from "lucide-react";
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

function resolveRange(searchParams: { preset?: string; from?: string; to?: string }): RangeResult {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);

  let preset: Preset = (searchParams.preset as Preset) || "today";
  if (searchParams.from || searchParams.to) preset = "custom";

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
      from = searchParams.from ? startOfDay(new Date(searchParams.from)) : new Date(todayStart);
      to = searchParams.to ? endOfDay(new Date(searchParams.to)) : todayEnd;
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

export default async function AdminReportsPage({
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

  const { data: stats } = await supabase
    .from("daily_stats")
    .select("*")
    .gte("day", range.fromDay)
    .lte("day", range.toDay)
    .order("day", { ascending: false });

  const { data: rawOrders } = await supabase
    .from("orders")
    .select("cashier_id, total_ttc, total_vat, profiles!orders_cashier_id_fkey(full_name, role)")
    .eq("status", "paid")
    .gte("paid_at", range.fromISO)
    .lte("paid_at", range.toISO);

  type CashierRow = {
    cashier_id: string | null;
    total_ttc: number | string;
    total_vat: number | string;
    profiles: { full_name: string; role: string } | { full_name: string; role: string }[] | null;
  };

  const byCashier = new Map<string, { full_name: string; role: string; orders: number; total: number; vat: number }>();
  for (const o of (rawOrders as CashierRow[] | null) || []) {
    if (!o.cashier_id) continue;
    const profileObj = Array.isArray(o.profiles) ? o.profiles[0] : o.profiles;
    const name = profileObj?.full_name || "Caissier inconnu";
    const role = profileObj?.role || "cashier";
    const cur = byCashier.get(o.cashier_id) || { full_name: name, role, orders: 0, total: 0, vat: 0 };
    cur.orders += 1;
    cur.total += Number(o.total_ttc);
    cur.vat += Number(o.total_vat);
    byCashier.set(o.cashier_id, cur);
  }
  const cashiers = Array.from(byCashier.entries())
    .map(([id, v]) => ({ id, ...v }))
    .sort((a, b) => b.total - a.total);

  const totalRevenue = cashiers.reduce((s, c) => s + c.total, 0);
  const totalOrders = cashiers.reduce((s, c) => s + c.orders, 0);
  const totalVat = cashiers.reduce((s, c) => s + c.vat, 0);
  const activeCashiers = cashiers.length;

  return (
    <div>
      <header className="flex items-center gap-3 mb-7 md:mb-9">
        <Link href="/admin/users" className="md:hidden w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "rgba(28,22,18,0.06)" }}>
          <ChevronLeft className="w-4 h-4" />
        </Link>
        <div>
          <div className="eyebrow mb-1">{range.label}</div>
          <h1 className="text-3xl md:text-5xl font-display font-medium" style={{ letterSpacing: "-0.025em" }}>
            Rapports
          </h1>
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
          type="date"
          name="from"
          defaultValue={range.fromDay}
          className="input"
          style={{ width: "auto", height: 40, padding: "0 14px", fontSize: 13 }}
        />
        <span className="text-xs" style={{ color: "var(--color-stone)" }}>au</span>
        <input
          type="date"
          name="to"
          defaultValue={range.toDay}
          className="input"
          style={{ width: "auto", height: 40, padding: "0 14px", fontSize: 13 }}
        />
        <button type="submit" className="btn-ghost">Appliquer</button>
      </form>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-10 md:mb-12">
        <KpiVibrant icon={TrendingUp} label="Recette" value={formatEUR(totalRevenue)} gradient="linear-gradient(135deg, #962B30 0%, #6E1F23 100%)" />
        <KpiVibrant icon={Receipt} label="Commandes" value={String(totalOrders)} gradient="linear-gradient(135deg, #B87333 0%, #D49356 100%)" />
        <KpiVibrant icon={FileText} label="TVA collectée" value={formatEUR(totalVat)} gradient="linear-gradient(135deg, #2F7D5C 0%, #7A9444 100%)" />
        <KpiVibrant icon={Users} label="Caissiers" value={String(activeCashiers)} gradient="linear-gradient(135deg, #785186 0%, #9D74AD 100%)" />
      </div>

      <div className="md:grid md:grid-cols-2 md:gap-10">
        {/* Recettes par caissier */}
        <section className="mb-8 md:mb-0">
          <SectionHeader eyebrow="Détail" title="Recettes par caissier" />
          {cashiers.length === 0 ? (
            <div className="surface py-7 px-6 text-center text-sm" style={{ color: "var(--color-stone)" }}>
              Aucune vente sur la période
            </div>
          ) : (
            <div className="space-y-2.5">
              {cashiers.map((c, i) => {
                const pct = totalRevenue > 0 ? Math.round((c.total / totalRevenue) * 100) : 0;
                const initials = c.full_name.split(" ").map(s => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
                const isTop = i === 0;
                return (
                  <div key={c.id} className="surface px-4 py-4 md:px-5 md:py-4">
                    <div className="flex items-center gap-3.5 mb-2.5">
                      <div
                        className="w-11 h-11 rounded-xl flex items-center justify-center text-[13px] font-semibold shrink-0 relative font-display"
                        style={{
                          background: isTop ? "var(--color-ink)" : "var(--color-bone-2)",
                          color: isTop ? "var(--color-bone-2)" : "var(--color-ink)",
                        }}
                      >
                        {initials || "?"}
                        {isTop && (
                          <div className="absolute -top-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center" style={{ background: "var(--color-oxblood)", color: "white" }}>
                            <Crown className="w-3 h-3" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-[15px] font-semibold font-display truncate flex items-center gap-1.5" style={{ letterSpacing: "-0.012em" }}>
                          {c.full_name}
                          {c.role === "owner" && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded" style={{ background: "rgba(184,115,51,0.12)", color: "var(--color-copper)", letterSpacing: "0.08em" }}>
                              Gérant
                            </span>
                          )}
                        </div>
                        <div className="text-[11.5px] mt-0.5 flex items-center gap-2" style={{ color: "var(--color-stone)" }}>
                          <span>{c.orders} commande{c.orders > 1 ? "s" : ""}</span>
                          <span style={{ color: "var(--color-stone-muted)" }}>·</span>
                          <span>TVA {formatEUR(c.vat)}</span>
                          <span style={{ color: "var(--color-stone-muted)" }}>·</span>
                          <span className="font-semibold tabular" style={{ color: "var(--color-ink)" }}>{pct}%</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[17px] font-semibold font-display tabular" style={{ letterSpacing: "-0.012em" }}>
                          {formatEUR(c.total)}
                        </div>
                      </div>
                    </div>
                    <div className="h-1 rounded-full overflow-hidden" style={{ background: "rgba(28,22,18,0.05)" }}>
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: isTop
                            ? "linear-gradient(90deg, var(--color-oxblood) 0%, var(--color-copper) 100%)"
                            : "var(--color-stone-warm)",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Détail par jour */}
        <section>
          <SectionHeader eyebrow="Chronologique" title="Détail par jour" />
          <div className="space-y-2">
            {(stats || []).map(d => (
              <div
                key={d.day}
                className="surface flex items-center justify-between px-4 py-3.5"
              >
                <div>
                  <div className="text-[14px] font-semibold font-display capitalize" style={{ letterSpacing: "-0.012em" }}>
                    {new Date(d.day).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: "var(--color-stone)" }}>
                    {d.orders_count} commande{d.orders_count > 1 ? "s" : ""} · TVA {formatEUR(Number(d.vat_collected))}
                  </div>
                </div>
                <div className="font-semibold text-[15px] tabular">{formatEUR(Number(d.revenue_ttc))}</div>
              </div>
            ))}
            {(!stats || stats.length === 0) && (
              <div className="surface py-7 px-6 text-center text-sm" style={{ color: "var(--color-stone)" }}>
                Aucune vente sur la période
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

function PresetChip({ preset, current, label }: { preset: Preset; current: Preset; label: string }) {
  const active = preset === current;
  return (
    <Link
      href={`/admin/reports?preset=${preset}` as never}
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

function KpiVibrant({ icon: Icon, label, value, gradient }: { icon: LucideIcon; label: string; value: string; gradient: string }) {
  return (
    <div className="kpi-vibrant" style={{ background: gradient }}>
      <div
        className="absolute -top-10 -right-10 w-32 h-32 rounded-full pointer-events-none"
        style={{ background: "radial-gradient(circle, rgba(255,255,255,0.18) 0%, transparent 70%)" }}
      />
      <div className="relative">
        <div className="flex items-start justify-between mb-2">
          <div className="text-[12px] font-bold uppercase opacity-90" style={{ letterSpacing: "0.16em" }}>{label}</div>
          <Icon className="w-5 h-5 opacity-75" />
        </div>
        <div
          className="font-display tabular leading-none mt-3"
          style={{ fontSize: 36, letterSpacing: "-0.025em" }}
        >
          {value}
        </div>
      </div>
    </div>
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
