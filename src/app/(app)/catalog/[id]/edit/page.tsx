import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ProductForm } from "@/components/product-form";

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: product }, { data: categories }, { data: me }] = await Promise.all([
    supabase.from("products").select("*").eq("id", id).single(),
    supabase.from("categories").select("*").order("sort_order"),
    supabase.from("profiles").select("role, can_manage_products").eq("id", user.id).single(),
  ]);

  if (!product) notFound();

  const canManageProducts = me?.role === "owner" || me?.can_manage_products === true;

  return <ProductForm product={product} categories={categories || []} canManageProducts={canManageProducts} />;
}
