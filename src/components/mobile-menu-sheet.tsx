"use client";

import Link from "next/link";
import type { Route } from "next";
import { useRouter, usePathname } from "next/navigation";
import { useCallback, useEffect, useTransition, useState } from "react";
import { LogOut, X, ChevronRight, KeyRound, type LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useDialog } from "@/components/dialog-provider";
import { NAV_GROUPS, type NavItem } from "@/lib/nav-groups";
import type { Profile } from "@/lib/types";

export function MobileMenuSheet({
  profile,
  onClose,
}: {
  profile: Profile;
  onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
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
      if (href === pathname) {
        onClose();
        return;
      }
      setPendingHref(href);
      startTransition(() => router.push(href));
    },
    [pathname, router, onClose]
  );

  useEffect(() => {
    if (pendingHref && pathname === pendingHref) {
      setPendingHref(null);
      onClose();
    }
  }, [pathname, pendingHref, onClose]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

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
    .map((s) => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div
      className="fixed inset-0 z-40 flex items-end animate-fade-in md:hidden"
      style={{ background: "rgba(28,22,18,0.55)", backdropFilter: "blur(6px)" }}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md mx-auto rounded-t-[28px] animate-slide-up max-h-[92dvh] flex flex-col overflow-hidden"
        style={{
          background: "var(--color-bone)",
          boxShadow: "0 -28px 70px -16px rgba(28,22,18,0.4)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle */}
        <div className="pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-11 h-1.5 rounded-full" style={{ background: "rgba(28,22,18,0.18)" }} />
        </div>

        {/* En-tête éditorial */}
        <div className="px-6 pt-4 pb-5 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="eyebrow mb-2">Navigation</div>
            <h2
              className="text-[34px] leading-[0.95] font-display"
              style={{ letterSpacing: "-0.025em" }}
            >
              Menu{" "}
              <em className="display-italic" style={{ color: "var(--color-oxblood)" }}>
                gérant.
              </em>
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Fermer le menu"
            className="w-10 h-10 rounded-xl flex items-center justify-center transition-colors active:scale-90 shrink-0 mt-1"
            style={{ background: "rgba(28,22,18,0.06)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 min-h-0 overflow-y-auto px-5 pb-2 scroll-hide">
          {NAV_GROUPS.map((group) => (
            <section key={group.label} className="mb-7">
              <div className="eyebrow mb-3 px-1">{group.label}</div>
              <div className="space-y-2">
                {group.items.map((item) => (
                  <MenuItem
                    key={item.href}
                    item={item}
                    active={isActive(item.href)}
                    onClick={() => navigate(item.href)}
                  />
                ))}
              </div>
            </section>
          ))}
        </nav>

        {/* User footer */}
        <div
          className="px-5 pt-4 pb-5 shrink-0"
          style={{
            background: "var(--color-bone-2)",
            boxShadow: "inset 0 1px 0 0 rgba(28,22,18,0.06)",
          }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-[14px] font-bold shrink-0 font-display"
              style={{
                background: "linear-gradient(135deg, #962B30 0%, #6E1F23 100%)",
                color: "var(--color-bone-2)",
                boxShadow: "0 8px 18px -4px rgba(150,43,48,0.55), inset 0 0.5px 0 rgba(255,255,255,0.18)",
              }}
            >
              {initials || "?"}
            </div>
            <div className="min-w-0 flex-1">
              <div
                className="text-[10px] font-bold uppercase mb-0.5"
                style={{ color: "var(--color-stone-warm)", letterSpacing: "0.18em" }}
              >
                {profile.role === "owner" ? "Gérant" : "Caissier"}
              </div>
              <div className="text-[16px] font-display truncate" style={{ letterSpacing: "-0.012em" }}>
                {profile.full_name}
              </div>
            </div>
            {profile.role === "owner" && (
              <Link
                href={"/security/pin/change" as Route}
                onClick={onClose}
                aria-label="Modifier mon PIN gérant"
                title="Modifier mon PIN"
                className="w-11 h-11 rounded-xl flex items-center justify-center transition-all active:scale-[0.97] shrink-0"
                style={{
                  background: "rgba(184,115,51,0.10)",
                  color: "var(--color-copper)",
                  boxShadow: "inset 0 0 0 1px rgba(184,115,51,0.18)",
                }}
              >
                <KeyRound className="w-[17px] h-[17px]" strokeWidth={2} />
              </Link>
            )}
            <button
              onClick={signOut}
              className="flex items-center gap-2 pl-3.5 pr-4 py-3 rounded-xl text-[13px] font-semibold transition-all active:scale-[0.97] shrink-0"
              style={{
                background: "white",
                color: "var(--color-ink)",
                boxShadow: "var(--shadow-soft)",
              }}
            >
              <LogOut className="w-4 h-4" />
              <span>Quitter</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function MenuItem({
  item,
  active,
  onClick,
}: {
  item: NavItem;
  active: boolean;
  onClick: () => void;
}) {
  const Icon: LucideIcon = item.icon;
  const accent = item.accent ?? "var(--color-ink)";
  const bg = item.bg ?? "rgba(28,22,18,0.06)";

  return (
    <Link
      href={item.href}
      prefetch
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
      className="flex items-center gap-3.5 px-3.5 py-3 rounded-2xl transition-all active:scale-[0.98] relative"
      style={
        active
          ? {
              background: "var(--color-ink)",
              color: "var(--color-bone-2)",
              boxShadow: "0 10px 24px -8px rgba(28,22,18,0.45), inset 0 0.5px 0 rgba(255,255,255,0.08)",
            }
          : {
              background: "white",
              color: "var(--color-ink)",
              boxShadow: "var(--shadow-soft)",
            }
      }
    >
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
        style={
          active
            ? {
                background: "rgba(255,255,255,0.12)",
                color: "var(--color-bone-2)",
                boxShadow: "inset 0 0.5px 0 rgba(255,255,255,0.18)",
              }
            : { background: bg, color: accent }
        }
      >
        <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.4 : 2} />
      </div>
      <div className="min-w-0 flex-1">
        <div
          className="text-[15px] font-display truncate"
          style={{ letterSpacing: "-0.012em", fontWeight: active ? 600 : 500 }}
        >
          {item.label}
        </div>
        {item.hint && (
          <div
            className="text-[11.5px] truncate mt-0.5"
            style={{
              color: active ? "rgba(245,239,227,0.6)" : "var(--color-stone)",
            }}
          >
            {item.hint}
          </div>
        )}
      </div>
      <ChevronRight
        className="w-4 h-4 shrink-0"
        style={{ color: active ? "rgba(245,239,227,0.45)" : "var(--color-stone-muted)" }}
      />
    </Link>
  );
}
