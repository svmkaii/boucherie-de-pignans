"use client";

import type { Route } from "next";
import { Home, Package, Scan, Receipt, Menu, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition, useState, useCallback, useEffect } from "react";
import { MobileMenuSheet } from "@/components/mobile-menu-sheet";
import type { Profile } from "@/lib/types";

export function TabBar({ profile }: { profile: Profile }) {
  const pathname = usePathname();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (path: string) => {
    const target = pendingHref ?? pathname;
    return target === path || (path !== "/" && target.startsWith(path));
  };

  // Onglet "Menu" actif si on est sur une page admin
  const isMenuActive = pathname.startsWith("/admin");

  const navigate = useCallback(
    (href: Route) => {
      if (href === pathname) return;
      setPendingHref(href);
      startTransition(() => {
        router.push(href);
      });
    },
    [pathname, router]
  );

  useEffect(() => {
    if (pendingHref && pathname === pendingHref) setPendingHref(null);
  }, [pathname, pendingHref]);

  return (
    <>
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-20 pb-3 pt-4 px-4"
        style={{ background: "linear-gradient(0deg, rgba(250,246,238,1) 65%, rgba(250,246,238,0))" }}
      >
        <div className="max-w-md mx-auto">
          <div
            className="rounded-2xl p-1.5 flex items-center justify-between"
            style={{
              background: "var(--color-ink)",
              boxShadow: "0 14px 32px -10px rgba(28,22,18,0.45), inset 0 0.5px 0 rgba(255,255,255,0.08)",
            }}
          >
            <Tab href="/" active={isActive("/") && (pendingHref ?? pathname) === "/"} icon={Home} label="Accueil" onNavigate={navigate} />
            <Tab href="/catalog" active={isActive("/catalog")} icon={Package} label="Catalogue" onNavigate={navigate} />
            <Tab href="/scan" active={isActive("/scan")} icon={Scan} label="Scanner" featured onNavigate={navigate} />
            <Tab href="/orders" active={isActive("/orders")} icon={Receipt} label="Tickets" onNavigate={navigate} />
            {profile.role === "owner" && (
              <MenuTab active={isMenuActive} onOpen={() => setMenuOpen(true)} />
            )}
          </div>
        </div>
      </nav>

      {menuOpen && profile.role === "owner" && (
        <MobileMenuSheet profile={profile} onClose={() => setMenuOpen(false)} />
      )}
    </>
  );
}

function Tab({
  href, active, icon: Icon, label, featured, onNavigate,
}: {
  href: Route;
  active: boolean;
  icon: LucideIcon;
  label: string;
  featured?: boolean;
  onNavigate: (href: Route) => void;
}) {
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    onNavigate(href);
  };

  if (featured) {
    return (
      <Link
        href={href}
        prefetch
        onClick={handleClick}
        className="relative flex flex-col items-center justify-center -mt-7"
        aria-label={label}
      >
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center transition-colors"
          style={{
            background: active ? "var(--color-oxblood)" : "var(--color-bone-2)",
            color: active ? "var(--color-bone-2)" : "var(--color-ink)",
            boxShadow: active
              ? "0 12px 28px -6px rgba(150,43,48,0.55), inset 0 0.5px 0 rgba(255,255,255,0.18)"
              : "0 8px 18px -4px rgba(245,239,227,0.35), inset 0 0.5px 0 rgba(255,255,255,0.5)",
          }}
        >
          <Icon className="w-6 h-6" strokeWidth={2.4} />
        </div>
      </Link>
    );
  }
  return (
    <Link
      href={href}
      prefetch
      onClick={handleClick}
      className="flex-1 flex flex-col items-center gap-1 py-2 px-1 rounded-xl transition-colors"
      style={{ color: active ? "var(--color-bone-2)" : "rgba(245,239,227,0.55)" }}
      aria-label={label}
    >
      <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.4 : 1.8} />
      <span className="text-[11.5px] font-semibold" style={{ letterSpacing: "0.02em" }}>{label}</span>
    </Link>
  );
}

function MenuTab({ active, onOpen }: { active: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex-1 flex flex-col items-center gap-1 py-2 px-1 rounded-xl transition-colors"
      style={{ color: active ? "var(--color-bone-2)" : "rgba(245,239,227,0.55)" }}
      aria-label="Ouvrir le menu"
    >
      <Menu className="w-[22px] h-[22px]" strokeWidth={active ? 2.4 : 1.8} />
      <span className="text-[11.5px] font-semibold" style={{ letterSpacing: "0.02em" }}>Menu</span>
    </button>
  );
}
