import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ProductForm } from "@/components/product-form";

export default async function NewProductPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: me }, { data: categories }] = await Promise.all([
    supabase.from("profiles").select("role, can_manage_products").eq("id", user.id).single(),
    supabase.from("categories").select("*").order("sort_order"),
  ]);

  const canManageProducts = me?.role === "owner" || me?.can_manage_products === true;
  if (!canManageProducts) redirect("/catalog");

  return <ProductForm categories={categories || []} canManageProducts />;
}
