import { AlertTriangle } from "lucide-react";
import { checkDbHealth } from "@/lib/db-health";

export async function DbHealthBanner({ role }: { role: "owner" | "cashier" }) {
  if (role !== "owner") return null;
  const issues = await checkDbHealth();
  if (issues.length === 0) return null;

  return (
    <div className="px-6 mt-2">
      <div
        className="rounded-2xl p-4 border"
        style={{
          background: "rgba(150,43,48,0.06)",
          borderColor: "rgba(150,43,48,0.25)",
          color: "var(--color-ink)",
        }}
      >
        <div className="flex items-start gap-3">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "var(--color-oxblood)", color: "var(--color-bone-2)" }}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold font-display" style={{ color: "var(--color-oxblood)" }}>
              {issues.length === 1
                ? "Configuration base de données incomplète"
                : `${issues.length} éléments manquent dans la base de données`}
            </div>
            <p className="text-[11px] mt-1" style={{ color: "var(--color-stone-warm)" }}>
              Ouvre Supabase → SQL Editor et exécute le(s) fichier(s) listé(s) pour rétablir le bon fonctionnement.
            </p>
            <ul className="mt-3 space-y-2">
              {issues.map((i) => (
                <li
                  key={i.id}
                  className="rounded-xl p-3"
                  style={{ background: "white", boxShadow: "0 1px 2px rgba(28,22,18,0.04)" }}
                >
                  <div className="text-[13px] font-medium font-display">{i.label}</div>
                  <div className="text-[11px] mt-0.5" style={{ color: "var(--color-stone-warm)" }}>
                    {i.detail}
                  </div>
                  {i.migration && (
                    <div
                      className="mt-2 inline-block text-[10px] px-2 py-1 rounded font-mono"
                      style={{ background: "var(--color-bone)", color: "var(--color-ink)" }}
                    >
                      {i.migration}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
