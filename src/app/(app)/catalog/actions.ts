"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function requireProductWrite() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Non authentifié" };

  const { data: profile, error: profileErr } = await supabase
    .from("profiles")
    .select("role, is_active, can_manage_products")
    .eq("id", user.id)
    .single();

  if (profileErr) return { ok: false as const, error: `Profil illisible : ${profileErr.message}` };
  if (!profile) return { ok: false as const, error: "Profil introuvable" };
  if (!profile.is_active) return { ok: false as const, error: "Compte désactivé" };
  if (profile.role !== "owner" && !profile.can_manage_products) {
    return { ok: false as const, error: "Le gérant doit autoriser ton compte avant de modifier le catalogue." };
  }
  return { ok: true as const };
}

const productSchema = z.object({
  name: z.string().min(2, "Nom trop court").max(120),
  barcode: z.string().min(0).max(50).optional().nullable(),
  price_ttc: z.number().min(0).max(100000),
  vat_rate: z.union([z.literal(0), z.literal(2.1), z.literal(5.5), z.literal(10), z.literal(20)]),
  category_id: z.string().uuid().nullable(),
  stock: z.number().min(0).max(100000),
  unit: z.enum(["piece", "kg", "g", "l", "ml"]),
  icon: z.string().max(8).optional(),
});

function parseFormData(formData: FormData) {
  return productSchema.safeParse({
    name: formData.get("name"),
    barcode: formData.get("barcode") || null,
    price_ttc: parseFloat(formData.get("price_ttc") as string),
    vat_rate: parseFloat(formData.get("vat_rate") as string),
    category_id: formData.get("category_id") || null,
    stock: parseFloat(formData.get("stock") as string) || 0,
    unit: formData.get("unit"),
    icon: formData.get("icon") || "📦",
  });
}

export async function createProduct(formData: FormData) {
  const guard = await requireProductWrite();
  if (!guard.ok) return { error: { _form: [guard.error] } };

  const supabase = await createClient();
  const parsed = parseFormData(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const { error } = await supabase.from("products").insert(parsed.data);
  if (error) return { error: { _form: [error.message] } };

  revalidatePath("/catalog");
  redirect("/catalog");
}

export async function updateProduct(id: string, formData: FormData) {
  const guard = await requireProductWrite();
  if (!guard.ok) return { error: { _form: [guard.error] } };

  const supabase = await createClient();
  const parsed = parseFormData(formData);
  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const { error } = await supabase.from("products").update(parsed.data).eq("id", id);
  if (error) return { error: { _form: [error.message] } };

  revalidatePath("/catalog");
  revalidatePath(`/catalog/${id}/edit`);
  redirect("/catalog");
}

const addStockSchema = z.object({
  id: z.string().uuid(),
  delta: z.number().positive().max(100000),
});

export async function addStock(id: string, delta: number) {
  const guard = await requireProductWrite();
  if (!guard.ok) return { error: guard.error };

  const parsed = addStockSchema.safeParse({ id, delta });
  if (!parsed.success) return { error: "Quantité invalide" };

  const supabase = await createClient();
  const { data: current, error: readErr } = await supabase
    .from("products")
    .select("stock, name, unit")
    .eq("id", id)
    .single();
  if (readErr || !current) return { error: readErr?.message ?? "Produit introuvable" };

  const newStock = Number((current.stock + parsed.data.delta).toFixed(3));
  const { error } = await supabase
    .from("products")
    .update({ stock: newStock })
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/catalog");
  return { success: true as const, newStock, name: current.name, unit: current.unit };
}

export async function archiveProduct(id: string) {
  const guard = await requireProductWrite();
  if (!guard.ok) return { error: guard.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from("products")
    .update({ is_active: false })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/catalog");
  return { success: true };
}
