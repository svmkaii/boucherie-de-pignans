import Link from "next/link";
import type { Route } from "next";
import type { LucideIcon } from "lucide-react";

export function AdminLink({
  href, icon: Icon, label, hint,
}: {
  href: Route;
  icon: LucideIcon;
  label: string;
  hint: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-2xl p-3 flex items-center gap-3 transition-all hover:translate-y-[-1px]"
      style={{ background: "white", boxShadow: "0 1px 3px rgba(28,22,18,0.04)" }}
    >
      <div
        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
        style={{ background: "rgba(28,22,18,0.06)" }}
      >
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <div className="text-sm font-medium font-display truncate">{label}</div>
        <div className="text-[11px] truncate" style={{ color: "var(--color-stone-warm)" }}>{hint}</div>
      </div>
    </Link>
  );
}
