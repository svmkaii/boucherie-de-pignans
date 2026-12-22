"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/lib/supabase/server";

const inviteSchema = z.object({
  email: z.string().email(),
  full_name: z.string().min(2).max(100),
  role: z.enum(["owner", "cashier"]),
  password: z.string().min(8).max(72),
});

async function requireOwner() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Non authentifié" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", user.id)
    .single();

  if (profile?.role !== "owner") return { ok: false as const, error: "Accès refusé" };
  return { ok: true as const, userId: user.id, tenantId: profile.tenant_id as string };
}

export async function inviteEmployee(formData: FormData) {
  const guard = await requireOwner();
  if (!guard.ok) return { error: guard.error };

  const parsed = inviteSchema.safeParse({
    email: formData.get("email"),
    full_name: formData.get("full_name"),
    role: formData.get("role"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.flatten().fieldErrors };

  const admin = createAdminClient();

  // Création directe (le owner gère les comptes physiquement avec ses employés).
  // tenant_id passé explicitement pour que le trigger handle_new_user rattache
  // l'employé au tenant de l'inviteur (et pas au fallback "tenant unique").
  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: {
      full_name: parsed.data.full_name,
      role: parsed.data.role,
      tenant_id: guard.tenantId,
    },
  });

  if (error || !data.user) return { error: error?.message || "Échec création" };

  // Le trigger handle_new_user a déjà créé un profil — on s'assure du rôle et tenant
  await admin.from("profiles").update({
    role: parsed.data.role,
    full_name: parsed.data.full_name,
    tenant_id: guard.tenantId,
  }).eq("id", data.user.id);

  revalidatePath("/admin/users");
  return { success: true };
}

export async function toggleEmployeeActive(profileId: string, active: boolean) {
  const guard = await requireOwner();
  if (!guard.ok) return { error: guard.error };

  if (!active && profileId === guard.userId) {
    return { error: "Tu ne peux pas désactiver ton propre compte." };
  }

  const supabase = await createClient();

  if (!active) {
    const { data: target } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", profileId)
      .single();

    if (target?.role === "owner") {
      const { count } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("role", "owner")
        .eq("is_active", true);

      if ((count ?? 0) <= 1) {
        return { error: "Impossible : c'est le dernier gérant actif. Promeus un autre compte d'abord." };
      }
    }
  }

  const { error } = await supabase
    .from("profiles")
    .update({ is_active: active })
    .eq("id", profileId);

  if (error) return { error: error.message };
  revalidatePath("/admin/users");
  return { success: true };
}

export async function setCanManageProducts(profileId: string, value: boolean) {
  const guard = await requireOwner();
  if (!guard.ok) return { error: guard.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ can_manage_products: value })
    .eq("id", profileId);

  if (error) return { error: error.message };
  revalidatePath("/admin/users");
  return { success: true };
}

const editSchema = z.object({
  full_name: z.string().min(2).max(100),
  email: z.string().email(),
  role: z.enum(["owner", "cashier"]),
});

export async function updateEmployeeInfo(profileId: string, formData: FormData) {
  const guard = await requireOwner();
  if (!guard.ok) return { error: guard.error };

  const parsed = editSchema.safeParse({
    full_name: formData.get("full_name"),
    email: formData.get("email"),
    role: formData.get("role"),
  });
  if (!parsed.success) return { error: "Champs invalides" };

  const supabase = await createClient();
  const { data: target } = await supabase
    .from("profiles")
    .select("role, is_active, tenant_id")
    .eq("id", profileId)
    .single();

  if (!target) return { error: "Employé introuvable" };
  if (target.tenant_id !== guard.tenantId) return { error: "Accès refusé" };

  // Empêche la rétrogradation du dernier gérant actif
  if (target.role === "owner" && parsed.data.role === "cashier" && target.is_active) {
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "owner")
      .eq("is_active", true);
    if ((count ?? 0) <= 1) {
      return { error: "Impossible : c'est le dernier gérant actif. Promeus un autre compte d'abord." };
    }
  }

  const admin = createAdminClient();

  // 1. Email via auth admin si changé
  const { data: authUser } = await admin.auth.admin.getUserById(profileId);
  if (authUser.user && authUser.user.email !== parsed.data.email) {
    const { error: authError } = await admin.auth.admin.updateUserById(profileId, {
      email: parsed.data.email,
      email_confirm: true,
    });
    if (authError) return { error: `Email : ${authError.message}` };
  }

  // 2. Nom et rôle dans profiles
  const { error: profileError } = await admin
    .from("profiles")
    .update({ full_name: parsed.data.full_name, role: parsed.data.role })
    .eq("id", profileId);
  if (profileError) return { error: profileError.message };

  revalidatePath("/admin/users");
  return { success: true };
}

const passwordSchema = z.object({
  password: z.string().min(8).max(72),
});

export async function resetEmployeePassword(profileId: string, formData: FormData) {
  const guard = await requireOwner();
  if (!guard.ok) return { error: guard.error };

  const parsed = passwordSchema.safeParse({ password: formData.get("password") });
  if (!parsed.success) return { error: "Mot de passe : 8 caractères minimum (72 maximum)" };

  const supabase = await createClient();
  const { data: target } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", profileId)
    .single();

  if (!target) return { error: "Employé introuvable" };
  if (target.tenant_id !== guard.tenantId) return { error: "Accès refusé" };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(profileId, {
    password: parsed.data.password,
  });
  if (error) return { error: error.message };

  revalidatePath("/admin/users");
  return { success: true };
}

export async function deleteEmployee(profileId: string) {
  const guard = await requireOwner();
  if (!guard.ok) return { error: guard.error };

  if (profileId === guard.userId) {
    return { error: "Tu ne peux pas supprimer ton propre compte." };
  }

  const supabase = await createClient();
  const { data: target } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", profileId)
    .single();

  if (target?.role === "owner" && target.is_active) {
    const { count } = await supabase
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "owner")
      .eq("is_active", true);

    if ((count ?? 0) <= 1) {
      return { error: "Impossible : c'est le dernier gérant actif. Promeus un autre compte d'abord." };
    }
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(profileId);
  if (error) return { error: error.message };

  revalidatePath("/admin/users");
  return { success: true };
}
