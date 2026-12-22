import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  parsePinCookie, PIN_COOKIE_NAME, isFreshPin,
} from "@/lib/pin-session";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll(); },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: any }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // IMPORTANT: do not run any logic between createServerClient and getUser()
  const { data: { user } } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const isPublic =
    pathname.startsWith("/login") ||
    pathname.startsWith("/reset-password") ||
    pathname.startsWith("/auth/confirm") ||
    pathname.startsWith("/account-disabled") ||
    pathname.startsWith("/sumup/callback") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/sumup/callback") ||
    pathname === "/manifest.json" ||
    pathname.startsWith("/icons");

  // Pages PIN — accessibles tant qu'on est authentifié, sans vérification
  // PIN supplémentaire (sinon on boucle).
  const isPinPage = pathname.startsWith("/security/pin");

  // Pas connecté → /login (sauf routes publiques et pages PIN)
  if (!user && !isPublic && !isPinPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Connecté sur /login → vers app
  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  // À partir d'ici on a forcément un user. Skip si page publique ou PIN.
  if (!user || isPublic || isPinPage) return response;

  // On a besoin du rôle + PIN. Une seule requête pour les deux décisions
  // (caissier-only ET PIN owner).
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, pin_hash")
    .eq("id", user.id)
    .single();

  if (!profile) return response;

  // ── Caissier : limité à /scan + /api ────────────────────────────────
  if (profile.role === "cashier") {
    const cashierAllowed =
      pathname === "/scan" ||
      pathname.startsWith("/scan/") ||
      pathname.startsWith("/api/");
    if (!cashierAllowed) {
      const url = request.nextUrl.clone();
      url.pathname = "/scan";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return response;
  }

  // ── Owner : couche PIN ──────────────────────────────────────────────
  if (profile.role === "owner") {
    // Les /api/* passent (l'auth Supabase suffit, et bloquer du JSON
    // depuis le middleware casse trop de flows comme la cloche notifs).
    if (pathname.startsWith("/api/")) return response;

    // Pas encore de PIN configuré → setup forcé
    if (!profile.pin_hash) {
      const url = request.nextUrl.clone();
      url.pathname = "/security/pin/setup";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }

    // Cookie PIN valide ?
    const cookieRaw = request.cookies.get(PIN_COOKIE_NAME)?.value;
    const cookieData = await parsePinCookie(cookieRaw, user.id);

    if (!cookieData) {
      const url = request.nextUrl.clone();
      url.pathname = "/security/pin";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }

    // Zone sensible : exiger PIN frais (< PIN_FRESH_MINUTES)
    const sensitiveZone = pathname.startsWith("/admin");
    if (sensitiveZone && !isFreshPin(cookieData.verifiedAt)) {
      const url = request.nextUrl.clone();
      url.pathname = "/security/pin";
      url.searchParams.set("next", pathname);
      url.searchParams.set("reauth", "1");
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
