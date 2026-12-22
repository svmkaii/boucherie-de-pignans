import { createClient } from "@/lib/supabase/server";
import { ScanView, type PendingOrderSummary } from "./scan-view";
import type { Product, Category } from "@/lib/types";

export default async function ScanPage() {
  const supabase = await createClient();
  const [
    { data: products },
    { data: categories },
    { data: pendingOrders },
  ] = await Promise.all([
    supabase.from("products").select("*").eq("is_active", true).order("name"),
    supabase.from("categories").select("*").order("sort_order"),
    supabase
      .from("orders")
      .select(
        "id, code, total_ttc, created_at, payment_method, order_items(id), profiles!orders_cashier_id_fkey(full_name)",
      )
      .eq("status", "awaiting_payment")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  return (
    <ScanView
      initialProducts={(products as Product[]) || []}
      categories={(categories as Category[]) || []}
      pendingOrders={(pendingOrders as PendingOrderSummary[]) || []}
    />
  );
}
