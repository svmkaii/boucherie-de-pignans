"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const tenantSchema = z.object({
  raison_sociale: z.string().min(1).max(200),
  forme_juridique: z.string().max(50).nullable(),
  adresse_ligne1: z.string().max(200).nullable(),
  adresse_ligne2: z.string().max(200).nullable(),
  code_postal: z.string().max(10).nullable(),
  ville: z.string().max(100).nullable(),
  pays: z.string().min(1).max(100),
  siret: z
    .string()
    .regex(/^\d{14}$/, "Le SIRET doit contenir exactement 14 chiffres")
    .nullable(),
  tva_intra: z
    .string()
    .regex(/^[A-Z]{2}[A-Z0-9]+$/, "Format attendu : code pays + numéro (ex. FR12345678901)")
    .nullable(),
  ape_naf: z
    .string()
    .regex(/^\d{4}[A-Z]$/, "Format attendu : 4 chiffres + 1 lettre (ex. 4722Z)")
    .nullable(),
  email: z.string().email().nullable(),
  telephone: z.string().max(30).nullable(),
});

function clean(v: FormDataEntryValue | null): string | null {
  if (v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

export async function updateTenant(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "owner") return { error: "Accès refusé" };

  const parsed = tenantSchema.safeParse({
    raison_sociale: clean(formData.get("raison_sociale")) ?? "",
    forme_juridique: clean(formData.get("forme_juridique")),
    adresse_ligne1: clean(formData.get("adresse_ligne1")),
    adresse_ligne2: clean(formData.get("adresse_ligne2")),
    code_postal: clean(formData.get("code_postal")),
    ville: clean(formData.get("ville")),
    pays: clean(formData.get("pays")) ?? "France",
    siret: clean(formData.get("siret"))?.replace(/\s+/g, "") ?? null,
    tva_intra: clean(formData.get("tva_intra"))?.replace(/\s+/g, "").toUpperCase() ?? null,
    ape_naf: clean(formData.get("ape_naf"))?.replace(/\s+/g, "").toUpperCase() ?? null,
    email: clean(formData.get("email")),
    telephone: clean(formData.get("telephone")),
  });

  if (!parsed.success) {
    return { error: parsed.error.flatten().fieldErrors };
  }

  const { error } = await supabase
    .from("tenants")
    .update(parsed.data)
    .eq("id", profile.tenant_id);

  if (error) return { error: error.message };

  revalidatePath("/admin/tenant");
  return { success: true };
}
