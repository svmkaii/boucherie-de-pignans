import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { OrdersView, type OrderRow, type CashierOption, type OrdersFilters, type StatusCounts } from "./orders-view";
import type { OrderStatus, PaymentMethod } from "@/lib/types";

const VALID_STATUSES: OrderStatus[] = ["paid", "awaiting_payment", "cancelled", "failed", "refunded", "draft"];
const VALID_PERIODS = ["today", "7d", "30d", "all", "custom"] as const;
const VALID_PAYMENTS: PaymentMethod[] = ["sumup", "cash", "other"];

type Period = typeof VALID_PERIODS[number];

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function periodBounds(period: Period, from?: string, to?: string): { start?: string; end?: string } {
  const now = new Date();
  if (period === "all") return {};
  if (period === "custom") {
    return {
      start: from ? `${from}T00:00:00` : undefined,
      end: to ? `${to}T23:59:59.999` : undefined,
    };
  }
  if (period === "today") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    return { start: start.toISOString() };
  }
  if (period === "7d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 7);
    start.setHours(0, 0, 0, 0);
    return { start: start.toISOString() };
  }
  if (period === "30d") {
    const start = new Date(now);
    start.setDate(start.getDate() - 30);
    start.setHours(0, 0, 0, 0);
    return { start: start.toISOString() };
  }
  return {};
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    period?: string;
    from?: string;
    to?: string;
    cashier?: string;
    payment?: string;
  }>;
}) {
  const sp = await searchParams;
  const supabase = await createClient();
  const me = await getCurrentProfile();

  // Normalize search params
  const q = sp.q?.trim() || undefined;
  const status: OrderStatus | undefined =
    sp.status && VALID_STATUSES.includes(sp.status as OrderStatus) ? (sp.status as OrderStatus) : undefined;
  const period: Period =
    sp.period && (VALID_PERIODS as readonly string[]).includes(sp.period) ? (sp.period as Period) : "30d";
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : undefined;
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : undefined;
  const cashierParam = sp.cashier?.trim() || undefined;
  const payment: PaymentMethod | undefined =
    sp.payment && VALID_PAYMENTS.includes(sp.payment as PaymentMethod) ? (sp.payment as PaymentMethod) : undefined;

  // Cashier list (for filter chips)
  const { data: profilesData } = await supabase
    .from("profiles")
    .select("id, full_name, role")
    .order("role", { ascending: true })
    .order("full_name", { ascending: true });
  const cashiers = (profilesData as CashierOption[] | null) || [];

  // "moi" alias → own id
  const cashierId = cashierParam === "moi" ? me?.id : cashierParam;

  // Period bounds
  const { start: periodStart, end: periodEnd } = periodBounds(period, from, to);

  // ============ Stats query (no status filter, but all other filters apply) ============
  // → gives us the counts per status for the active period/cashier/payment/search
  let statsQuery = supabase
    .from("orders")
    .select("status, total_ttc", { count: "exact" });
  if (periodStart) statsQuery = statsQuery.gte("created_at", periodStart);
  if (periodEnd) statsQuery = statsQuery.lte("created_at", periodEnd);
  if (cashierId) statsQuery = statsQuery.eq("cashier_id", cashierId);
  if (payment) statsQuery = statsQuery.eq("payment_method", payment);
  if (q) statsQuery = statsQuery.or(`code.ilike.%${q}%,sumup_tx_code.ilike.%${q}%`);

  const { data: statsRows } = await statsQuery;
  const statsList = (statsRows as { status: OrderStatus; total_ttc: number | string }[] | null) || [];

  const counts: StatusCounts = {
    all: statsList.length,
    paid: 0,
    awaiting_payment: 0,
    cancelled: 0,
    failed: 0,
    refunded: 0,
    draft: 0,
  };
  let totalRevenuePaid = 0;
  statsList.forEach((r) => {
    counts[r.status] = (counts[r.status] || 0) + 1;
    if (r.status === "paid") totalRevenuePaid += Number(r.total_ttc);
  });

  // ============ Main query (full filters incl. status) ============
  let query = supabase
    .from("orders")
    .select("*, order_items(id), profiles!orders_cashier_id_fkey(full_name, role)")
    .order("created_at", { ascending: false })
    .limit(200);

  if (periodStart) query = query.gte("created_at", periodStart);
  if (periodEnd) query = query.lte("created_at", periodEnd);
  if (cashierId) query = query.eq("cashier_id", cashierId);
  if (payment) query = query.eq("payment_method", payment);
  if (status) query = query.eq("status", status);
  if (q) query = query.or(`code.ilike.%${q}%,sumup_tx_code.ilike.%${q}%`);

  const { data: orders } = await query;
  const list = (orders as OrderRow[]) || [];

  const filters: OrdersFilters = {
    q: q ?? "",
    status: status ?? null,
    period,
    from: from ?? "",
    to: to ?? "",
    cashier: cashierParam ?? "",
    payment: payment ?? null,
  };

  return (
    <OrdersView
      list={list}
      cashiers={cashiers}
      currentUserId={me?.id ?? null}
      filters={filters}
      counts={counts}
      totalRevenuePaid={totalRevenuePaid}
    />
  );
}
