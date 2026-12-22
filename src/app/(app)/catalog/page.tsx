import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { CatalogView } from "./catalog-view";
import type { Product, Category } from "@/lib/types";

export default async function CatalogPage() {
  const supabase = await createClient();
  const [{ data: products }, { data: categories }, me] = await Promise.all([
    supabase.from("products").select("*").eq("is_active", true).order("name"),
    supabase.from("categories").select("*").order("sort_order"),
    getCurrentProfile(),
  ]);

  const canManageProducts = me?.role === "owner" || me?.can_manage_products === true;

  return (
    <CatalogView
      products={(products as Product[]) || []}
      categories={(categories as Category[]) || []}
      canManageProducts={canManageProducts}
    />
  );
}
