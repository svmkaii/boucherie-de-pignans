import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import {
  Scan, ArrowUpRight, TrendingUp, Package, Receipt, Clock, Check,
  Users, ClipboardCheck, Activity, FileSpreadsheet, Database, Building2, Crown,
  type LucideIcon,
} from "lucide-react";
import { formatEUR } from "@/lib/vat";

interface CashierAgg {
  cashier_id: string;
  full_name: string;
  count: number;
  total: number;
}

export default async function HomePage() {
  const supabase = await createClient();

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayISO = today.toISOString();

  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthStartISO = monthStart.toISOString();

  const [
    { data: todayOrders },
    { data: monthOrders },
    { data: productsCount },
    { data: recentOrders },
    { data: todayCashierOrders },
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("id, total_ttc")
      .eq("status", "paid")
      .gte("paid_at", todayISO),
    supabase
      .from("orders")
      .select("id, total_ttc")
      .eq("status", "paid")
      .gte("paid_at", monthStartISO),
    supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true),
    supabase
      .from("orders")
      .select("id, code, total_ttc, created_at, status, order_items(id)")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("orders")
      .select("cashier_id, total_ttc, profiles!orders_cashier_id_fkey(full_name)")
      .eq("status", "paid")
      .gte("paid_at", todayISO),
  ]);

  const todayRevenue = (todayOrders || []).reduce((s, o) => s + Number(o.total_ttc), 0);
  const todayCount = (todayOrders || []).length;
  const monthRevenue = (monthOrders || []).reduce((s, o) => s + Number(o.total_ttc), 0);
  const monthCount = (monthOrders || []).length;
  const totalProducts = (productsCount as unknown as number) || 0;

  const cashierMap = new Map<string, CashierAgg>();
  type CashierOrderRow = {
    cashier_id: string | null;
    total_ttc: number | string;
    profiles: { full_name: string } | { full_name: string }[] | null;
  };
  for (const o of (todayCashierOrders as CashierOrderRow[] | null) || []) {
    if (!o.cashier_id) continue;
    const profileObj = Array.isArray(o.profiles) ? o.profiles[0] : o.profiles;
    const name = profileObj?.full_name || "Caissier inconnu";
    const cur = cashierMap.get(o.cashier_id) || { cashier_id: o.cashier_id, full_name: name, count: 0, total: 0 };
    cur.count += 1;
    cur.total += Number(o.total_ttc);
    cashierMap.set(o.cashier_id, cur);
  }
  const cashiers = Array.from(cashierMap.values()).sort((a, b) => b.total - a.total);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Sabah el khir" : hour < 18 ? "As-salâm 'aleykom" : "Mas el khir";
  const todayLabel = today.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <div className="animate-fade-up">
      {/* === En-tête éditorial avec serif italique === */}
      <header className="mb-9 md:mb-14">
        <div className="eyebrow mb-3">{todayLabel}</div>
        <h1
          className="text-[40px] md:text-[68px] leading-[0.95] font-display"
          style={{ letterSpacing: "-0.025em" }}
        >
          {greeting},<br />
          <em className="display-italic" style={{ color: "var(--color-oxblood)" }}>belle journée.</em>
        </h1>
        <p className="mt-4 text-sm md:text-base max-w-md" style={{ color: "var(--color-stone)" }}>
          Voici votre journée d&apos;un coup d&apos;œil — recettes, caissiers, ventes récentes.
        </p>
      </header>

      {/* === Hero scan avec mesh gradient === */}
      <Link
        href="/scan"
        className="block mesh-warm paper-grain p-7 md:p-12 mb-10 md:mb-12 relative overflow-hidden group rounded-[28px]"
        style={{
          color: "var(--color-bone-2)",
          boxShadow: "0 30px 70px -20px rgba(150,43,48,0.55)",
        }}
      >
        <div className="relative md:flex md:items-end md:justify-between md:gap-10">
          <div className="md:max-w-md">
            <div className="text-[10px] font-bold uppercase opacity-75 mb-3" style={{ letterSpacing: "0.22em" }}>
              Encaissement
            </div>
            <div
              className="text-4xl md:text-6xl font-display leading-[1.0]"
              style={{ letterSpacing: "-0.025em" }}
            >
              Démarrer<br />
              <em className="display-italic" style={{ color: "#FFE7C4" }}>une vente.</em>
            </div>
            <div className="flex items-center gap-2 mt-6 md:mt-8 text-sm opacity-90">
              <span>Scanner les produits du client</span>
              <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </div>
          </div>
          <div
            className="hidden md:flex w-24 h-24 rounded-3xl items-center justify-center shrink-0"
            style={{
              background: "rgba(255,255,255,0.12)",
              backdropFilter: "blur(12px)",
              border: "1px solid rgba(255,255,255,0.18)",
              boxShadow: "0 12px 30px -8px rgba(0,0,0,0.25)",
            }}
          >
            <Scan className="w-10 h-10" />
          </div>
          <div
            className="md:hidden absolute top-7 right-7 w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              background: "rgba(255,255,255,0.15)",
              backdropFilter: "blur(8px)",
              border: "1px solid rgba(255,255,255,0.18)",
            }}
          >
            <Scan className="w-6 h-6" />
          </div>
        </div>
      </Link>

      {/* === KPI vibrants === */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-12 md:mb-14">
        <KpiVibrant
          label="Recette du jour"
          value={formatEUR(todayRevenue)}
          sub={`${todayCount} commande${todayCount > 1 ? "s" : ""}`}
          icon={TrendingUp}
          gradient="linear-gradient(135deg, #962B30 0%, #6E1F23 100%)"
        />
        <KpiVibrant
          label="Recette du mois"
          value={formatEUR(monthRevenue)}
          sub={`${monthCount} ticket${monthCount > 1 ? "s" : ""}`}
          icon={Receipt}
          gradient="linear-gradient(135deg, #B87333 0%, #D49356 100%)"
        />
        <KpiVibrant
          label="Caissiers actifs"
          value={String(cashiers.length)}
          sub="aujourd'hui"
          icon={Users}
          gradient="linear-gradient(135deg, #785186 0%, #9D74AD 100%)"
        />
        <KpiVibrant
          label="Catalogue"
          value={String(totalProducts)}
          sub="références"
          icon={Package}
          gradient="linear-gradient(135deg, #2F7D5C 0%, #7A9444 100%)"
        />
      </div>

      <div className="md:grid md:grid-cols-3 md:gap-12">
        <div className="md:col-span-2 space-y-12 md:space-y-14">
          {/* Top caissiers */}
          <section>
            <SectionHeader
              eyebrow="Aujourd'hui"
              title="Recettes par caissier"
              link={{ href: "/admin/reports", label: "Historique complet" }}
            />
            {cashiers.length === 0 ? (
              <EmptyState>Personne n&apos;a encore encaissé aujourd&apos;hui.</EmptyState>
            ) : (
              <div className="space-y-2.5">
                {cashiers.map((c, i) => {
                  const pct = todayRevenue > 0 ? Math.round((c.total / todayRevenue) * 100) : 0;
                  return <CashierRow key={c.cashier_id} cashier={c} pct={pct} rank={i} />;
                })}
              </div>
            )}
          </section>

          {/* Récentes */}
          <section>
            <SectionHeader
              eyebrow="Activité"
              title="Tickets récents"
              link={{ href: "/orders", label: "Tout voir" }}
            />
            <div className="space-y-2">
              {(recentOrders || []).map((o) => (
                <RecentOrderRow key={o.id} order={o} />
              ))}
              {(!recentOrders || recentOrders.length === 0) && (
                <EmptyState>Aucun ticket pour l&apos;instant.</EmptyState>
              )}
            </div>
          </section>
        </div>

        {/* Outils gérant */}
        <div className="mt-12 md:mt-0">
          <SectionHeader eyebrow="Pilotage" title="Outils gérant" />
          <div className="grid grid-cols-2 md:grid-cols-1 gap-2.5">
            <ToolLink href="/admin/reports" icon={TrendingUp} label="Rapports" hint="Recettes & caissiers" accent="#962B30" bg="rgba(150,43,48,0.10)" />
            <ToolLink href="/admin/closures" icon={ClipboardCheck} label="Clôtures Z" hint="NF525 — états signés" accent="#B87333" bg="rgba(184,115,51,0.10)" />
            <ToolLink href="/admin/users" icon={Users} label="Employés" hint="Comptes & droits" accent="#785186" bg="rgba(120,81,134,0.10)" />
            <ToolLink href="/admin/journal" icon={Activity} label="Journal" hint="Événements signés" accent="#2F7D5C" bg="rgba(47,125,92,0.10)" />
            <ToolLink href="/admin/fec" icon={FileSpreadsheet} label="Export FEC" hint="Comptabilité" accent="#3B6AA0" bg="rgba(59,106,160,0.10)" />
            <ToolLink href="/admin/backup" icon={Database} label="Sauvegarde" hint="Dump chiffré" accent="#6B5F52" bg="rgba(107,95,82,0.10)" />
            <ToolLink href="/admin/tenant" icon={Building2} label="Mon entreprise" hint="Mentions légales" accent="#1C1612" bg="rgba(28,22,18,0.06)" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   Sous-composants
   ============================================================================ */

function SectionHeader({
  eyebrow, title, link,
}: {
  eyebrow?: string;
  title: string;
  link?: { href: string; label: string };
}) {
  return (
    <div className="mb-5 md:mb-6 flex items-end justify-between gap-3">
      <div>
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h2 className="text-2xl md:text-3xl font-display" style={{ letterSpacing: "-0.022em" }}>
          {title}
        </h2>
      </div>
      {link && (
        <Link
          href={link.href as never}
          className="text-xs md:text-[13px] font-semibold flex items-center gap-1 shrink-0 group"
          style={{ color: "var(--color-stone)" }}
        >
          {link.label}
          <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </Link>
      )}
    </div>
  );
}

function KpiVibrant({ label, value, sub, icon: Icon, gradient }: {
  label: string; value: string; sub: string; icon: LucideIcon; gradient: string;
}) {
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
        <div className="text-[12.5px] opacity-85 mt-2.5">{sub}</div>
      </div>
    </div>
  );
}

function CashierRow({ cashier, pct, rank }: { cashier: CashierAgg; pct: number; rank: number }) {
  const initials = cashier.full_name.split(" ").map(s => s[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  const isTop = rank === 0;
  const bgColors = ["#962B30", "#B87333", "#785186"];
  const avatarBg = isTop ? "var(--color-ink)" : bgColors[rank] || "var(--color-bone-2)";
  const avatarColor = rank < 3 ? "var(--color-bone-2)" : "var(--color-ink)";
  return (
    <div className="surface px-4 py-4 md:px-5 md:py-5 group">
      <div className="flex items-center gap-3.5 mb-3">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center text-[14px] font-bold shrink-0 relative font-grotesque"
          style={{ background: avatarBg, color: avatarColor }}
        >
          {initials || "?"}
          {isTop && (
            <div
              className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #B87333 0%, #962B30 100%)",
                color: "white",
                boxShadow: "0 4px 10px -2px rgba(150,43,48,0.5)",
              }}
            >
              <Crown className="w-3.5 h-3.5" />
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[16px] font-display truncate" style={{ letterSpacing: "-0.018em" }}>
            {cashier.full_name}
          </div>
          <div className="text-[12px] mt-0.5 flex items-center gap-2 font-grotesque" style={{ color: "var(--color-stone)" }}>
            <span>{cashier.count} commande{cashier.count > 1 ? "s" : ""}</span>
            <span style={{ color: "var(--color-stone-muted)" }}>·</span>
            <span className="font-semibold tabular" style={{ color: "var(--color-ink)" }}>{pct}%</span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[20px] font-display tabular" style={{ letterSpacing: "-0.022em" }}>
            {formatEUR(cashier.total)}
          </div>
        </div>
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(28,22,18,0.05)" }}>
        <div
          className="h-full rounded-full"
          style={{
            width: `${pct}%`,
            background: isTop
              ? "linear-gradient(90deg, #962B30 0%, #B87333 100%)"
              : rank === 1
                ? "linear-gradient(90deg, #B87333 0%, #D49356 100%)"
                : rank === 2
                  ? "linear-gradient(90deg, #785186 0%, #9D74AD 100%)"
                  : "var(--color-stone-warm)",
          }}
        />
      </div>
    </div>
  );
}

function RecentOrderRow({ order }: { order: { id: string; code: string; total_ttc: number; created_at: string; status: string; order_items: { id: string }[] } }) {
  return (
    <Link
      href={`/orders/${order.id}` as never}
      className="surface flex items-center gap-3.5 px-4 py-3.5 group transition-colors hover:bg-stone-50/40"
    >
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
        style={{
          background: "linear-gradient(135deg, rgba(150,43,48,0.10) 0%, rgba(184,115,51,0.08) 100%)",
          color: "var(--color-oxblood)",
        }}
      >
        <Receipt className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-[14.5px] font-semibold font-display truncate" style={{ letterSpacing: "-0.012em" }}>
          {order.code}
        </div>
        <div className="text-[11.5px] flex items-center gap-1.5 mt-0.5" style={{ color: "var(--color-stone)" }}>
          <Clock className="w-3 h-3" />
          <RelativeTime date={order.created_at} />
          <span style={{ color: "var(--color-stone-muted)" }}>·</span>
          <span>{order.order_items?.length || 0} article{(order.order_items?.length || 0) > 1 ? "s" : ""}</span>
        </div>
      </div>
      <div className="text-right">
        <div className="text-[16px] font-display tabular" style={{ letterSpacing: "-0.012em" }}>
          {formatEUR(Number(order.total_ttc))}
        </div>
        {order.status === "paid" && (
          <div className="text-[10px] font-semibold flex items-center justify-end gap-1 mt-0.5" style={{ color: "var(--color-emerald)" }}>
            <Check className="w-2.5 h-2.5" strokeWidth={3} /> Payé
          </div>
        )}
      </div>
    </Link>
  );
}

function ToolLink({
  href, icon: Icon, label, hint, accent, bg,
}: {
  href: string;
  icon: LucideIcon;
  label: string;
  hint: string;
  accent: string;
  bg: string;
}) {
  return (
    <Link
      href={href as never}
      className="surface flex items-center gap-3 px-3.5 py-3.5 transition-colors hover:bg-stone-50/40 group"
    >
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
        style={{ background: bg, color: accent }}
      >
        <Icon className="w-4 h-4" strokeWidth={2.2} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-semibold font-display truncate" style={{ letterSpacing: "-0.012em" }}>
          {label}
        </div>
        <div className="text-[11px] truncate" style={{ color: "var(--color-stone)" }}>{hint}</div>
      </div>
    </Link>
  );
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="surface px-5 py-7 text-center text-sm" style={{ color: "var(--color-stone)" }}>
      {children}
    </div>
  );
}

function RelativeTime({ date }: { date: string }) {
  const d = new Date(date);
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return <>à l&apos;instant</>;
  if (mins < 60) return <>il y a {mins} min</>;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return <>il y a {hours}h</>;
  const days = Math.floor(hours / 24);
  return <>il y a {days}j</>;
}
