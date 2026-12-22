"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname, useRouter } from "next/navigation";
import { useTransition, useState, useCallback, useEffect } from "react";
import { Beef, LogOut, KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useDialog } from "@/components/dialog-provider";
import { NotificationsBell } from "@/components/notifications-bell";
import { NAV_GROUPS } from "@/lib/nav-groups";
import type { Profile } from "@/lib/types";

export function Sidebar({ profile }: { profile: Profile }) {
  const pathname = usePathname();
  const router = useRouter();
  const dialog = useDialog();
  const [, startTransition] = useTransition();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  const target = pendingHref ?? pathname;
  const isActive = (path: string) => {
    if (path === "/") return target === "/";
    return target === path || target.startsWith(`${path}/`);
  };

  const navigate = useCallback(
    (href: Route) => {
      if (href === pathname) return;
      setPendingHref(href);
      startTransition(() => router.push(href));
    },
    [pathname, router]
  );

  useEffect(() => {
    if (pendingHref && pathname === pendingHref) setPendingHref(null);
  }, [pathname, pendingHref]);

  const signOut = async () => {
    const ok = await dialog.confirm({
      title: "Se déconnecter ?",
      message: "Tu devras retaper ton mot de passe pour reprendre les ventes.",
      confirmLabel: "Déconnexion",
      cancelLabel: "Rester connecté",
      destructive: true,
    });
    if (!ok) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const initials = profile.full_name
    .split(" ")
    .map(s => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <aside
      className="hidden md:flex md:flex-col fixed left-0 top-0 bottom-0 w-64 z-30"
      style={{
        background: "var(--color-bone-2)",
        boxShadow: "inset -1px 0 0 0 rgba(28,22,18,0.06)",
      }}
    >
      {/* Brand + cloche notifications (gérant uniquement) */}
      <div className="px-5 pt-7 pb-6 flex items-center gap-3">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            background: "linear-gradient(135deg, #962B30 0%, #6E1F23 100%)",
            color: "var(--color-bone-2)",
            boxShadow: "0 8px 18px -4px rgba(150,43,48,0.55), inset 0 0.5px 0 rgba(255,255,255,0.18)",
          }}
        >
          <Beef className="w-6 h-6" strokeWidth={2.2} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-bold uppercase mb-0.5" style={{ color: "var(--color-stone-warm)", letterSpacing: "0.18em" }}>
            Caisse
          </div>
          <div className="text-[16px] font-display leading-tight truncate" style={{ letterSpacing: "-0.018em" }}>
            Boucherie<br />
            <em className="display-italic" style={{ color: "var(--color-oxblood)" }}>de Pignans</em>
          </div>
        </div>
        {profile.role === "owner" && <NotificationsBell variant="brand" />}
      </div>

      <div className="mx-5 mb-3" style={{ height: 1, background: "rgba(28,22,18,0.06)" }} />

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 pb-3 scroll-hide">
        {NAV_GROUPS.map(group => (
          <div key={group.label} className="mb-6">
            <div
              className="px-3 mb-2 text-[11px] font-bold uppercase"
              style={{ color: "var(--color-stone-warm)", letterSpacing: "0.2em" }}
            >
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map(item => {
                const active = isActive(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch
                    onClick={(e) => { e.preventDefault(); navigate(item.href); }}
                    className="flex items-center gap-3 px-3 py-3 rounded-xl text-[15px] transition-colors relative"
                    style={{
                      background: active ? "var(--color-ink)" : "transparent",
                      color: active ? "var(--color-bone-2)" : "var(--color-ink)",
                      fontWeight: active ? 600 : 500,
                      letterSpacing: "-0.01em",
                      boxShadow: active ? "0 6px 14px -4px rgba(28,22,18,0.35)" : "none",
                    }}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.4 : 1.8} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User footer */}
      <div className="px-3 pb-4 pt-3" style={{ boxShadow: "inset 0 1px 0 0 rgba(28,22,18,0.06)" }}>
        <div className="flex items-center gap-3 px-2 py-2">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center text-[13px] font-bold shrink-0 font-display"
            style={{
              background: "linear-gradient(135deg, #962B30 0%, #6E1F23 100%)",
              color: "var(--color-bone-2)",
              boxShadow: "0 6px 14px -4px rgba(150,43,48,0.55)",
            }}
          >
            {initials || "?"}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-display truncate" style={{ letterSpacing: "-0.012em" }}>
              {profile.full_name}
            </div>
            <div className="text-[11px] font-bold uppercase" style={{ color: "var(--color-stone-warm)", letterSpacing: "0.16em" }}>
              Gérant
            </div>
          </div>
          {profile.role === "owner" && (
            <Link
              href={"/security/pin/change" as Route}
              prefetch
              aria-label="Modifier mon PIN gérant"
              title="Modifier mon PIN"
              className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors"
              style={{ background: "rgba(184,115,51,0.10)", color: "var(--color-copper)" }}
            >
              <KeyRound className="w-[17px] h-[17px]" strokeWidth={2} />
            </Link>
          )}
          <button
            onClick={signOut}
            aria-label="Déconnexion"
            className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors"
            style={{ background: "rgba(28,22,18,0.05)", color: "var(--color-ink)" }}
          >
            <LogOut className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>
    </aside>
  );
}
