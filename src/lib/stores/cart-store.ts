import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Product, CartLine } from "@/lib/types";
import { computeCartTotals } from "@/lib/vat";

interface CartState {
  lines: CartLine[];
  addProduct: (product: Product, qty?: number) => void;
  setQty: (productId: string, qty: number) => void;
  removeLine: (productId: string) => void;
  clear: () => void;
  totals: () => ReturnType<typeof computeCartTotals>;
  count: () => number;
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      lines: [],

      addProduct: (product, qty = 1) => set((state) => {
        const existing = state.lines.find(l => l.product.id === product.id);
        const increment = product.unit === "kg" ? 0.1 : 1;
        const addQty = qty || increment;
        if (existing) {
          return {
            lines: state.lines.map(l =>
              l.product.id === product.id
                ? { ...l, qty: round3(l.qty + addQty) }
                : l
            ),
          };
        }
        return { lines: [...state.lines, { product, qty: addQty }] };
      }),

      setQty: (productId, qty) => set((state) => {
        if (qty <= 0) return { lines: state.lines.filter(l => l.product.id !== productId) };
        return {
          lines: state.lines.map(l =>
            l.product.id === productId ? { ...l, qty: round3(qty) } : l
          ),
        };
      }),

      removeLine: (productId) => set((state) => ({
        lines: state.lines.filter(l => l.product.id !== productId),
      })),

      clear: () => set({ lines: [] }),

      totals: () => computeCartTotals(get().lines),
      count: () => get().lines.length,
    }),
    {
      name: "noqta-cart",
      storage: createJSONStorage(() => sessionStorage), // session-bound; pas localStorage
    }
  )
);

function round3(n: number) { return Math.round(n * 1000) / 1000; }
