import Link from "next/link";
import { Ban, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export async function OutOfStockBanner({ role }: { role: "owner" | "cashier" }) {
  if (role !== "owner") return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, name, icon")
    .eq("is_active", true)
    .lte("stock", 0)
    .order("updated_at", { ascending: false })
    .limit(6);

  if (error || !data || data.length === 0) return null;

  const total = data.length;
  const preview = data.slice(0, 3);

  return (
    <div className="px-6 md:px-0 mt-2">
      <Link
        href="/catalog"
        className="block rounded-2xl p-4 transition-transform active:scale-[0.99] hover:translate-y-[-1px]"
        style={{
          background: "linear-gradient(135deg, rgba(150,43,48,0.08) 0%, rgba(184,115,51,0.10) 100%)",
          boxShadow: "inset 0 0 0 0.5px rgba(150,43,48,0.18), 0 6px 18px -10px rgba(150,43,48,0.25)",
        }}
      >
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              background: "linear-gradient(135deg, #C24850 0%, #962B30 100%)",
              color: "var(--color-bone-2)",
              boxShadow: "0 6px 14px -4px rgba(150,43,48,0.45)",
            }}
          >
            <Ban className="w-4 h-4" strokeWidth={2.4} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <div
                className="text-sm font-semibold font-display"
                style={{ color: "var(--color-oxblood)", letterSpacing: "-0.012em" }}
              >
                {total === 1
                  ? "1 produit en rupture de stock"
                  : `${total} produits en rupture de stock`}
              </div>
              <ChevronRight
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: "var(--color-stone-warm)" }}
              />
            </div>
            <div
              className="text-[11.5px] mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1"
              style={{ color: "var(--color-stone)" }}
            >
              {preview.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md"
                  style={{ background: "rgba(255,255,255,0.6)" }}
                >
                  <span>{p.icon || "📦"}</span>
                  <span className="font-medium">{p.name}</span>
                </span>
              ))}
              {total > preview.length && (
                <span style={{ color: "var(--color-stone-warm)" }}>
                  +{total - preview.length} autre{total - preview.length > 1 ? "s" : ""}
                </span>
              )}
            </div>
            <div
              className="text-[10.5px] mt-2"
              style={{ color: "var(--color-stone-warm)" }}
            >
              Voir le catalogue pour réapprovisionner →
            </div>
          </div>
        </div>
      </Link>
    </div>
  );
}
