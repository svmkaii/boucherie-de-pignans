import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: any }>) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Server Component context — middleware refresh handles this
          }
        },
      },
    }
  );
}

/**
 * Cache au niveau de la requête : layout + page partagent la même réponse
 * au lieu d'appeler Supabase Auth deux fois par navigation.
 *
 * On utilise getSession() (lecture locale du cookie JWT, AUCUN appel réseau)
 * plutôt que getUser() (round-trip vers Supabase Auth). C'est sûr car le
 * middleware Next a déjà validé/rafraîchi la session avant d'atteindre
 * cette page — voir src/middleware.ts.
 */
export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user ?? null;
});

export const getCurrentProfile = cache(async () => {
  const user = await getCurrentUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  return data;
});

/**
 * Client admin (service role) — à utiliser UNIQUEMENT dans les routes
 * webhook serveur où l'on doit bypass RLS (ex. callback SumUp).
 * Ne JAMAIS importer ce module depuis un Client Component.
 */
import { createClient as createServiceClient } from "@supabase/supabase-js";

export function createAdminClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}
