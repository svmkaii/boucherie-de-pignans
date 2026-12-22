import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/server";
import { TabBar } from "@/components/tabbar";
import { AppHeader } from "@/components/app-header";
import { CashierHeader } from "@/components/cashier-header";
import { Sidebar } from "@/components/sidebar";
import { DialogProvider } from "@/components/dialog-provider";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.is_active) redirect("/account-disabled");

  // Caissier : layout ultra simplifié, pas de sidebar ni de tabbar
  if (profile.role === "cashier") {
    return (
      <DialogProvider>
        <div className="min-h-screen" style={{ minHeight: "100dvh" }}>
          <div className="max-w-md md:max-w-6xl mx-auto">
            <CashierHeader profile={profile} />
            <main className="px-6 md:px-10 pt-2 pb-10">{children}</main>
          </div>
        </div>
      </DialogProvider>
    );
  }

  // Gérant : sidebar desktop + tabbar mobile
  // Les notifications (DB health, stock, codes-barres, tickets en attente)
  // sont centralisées dans la cloche du Sidebar / AppHeader.
  return (
    <DialogProvider>
      <Sidebar profile={profile} />
      <div className="min-h-screen md:pl-64" style={{ minHeight: "100dvh" }}>
        <div className="max-w-md md:max-w-6xl mx-auto md:px-10 pb-24 md:pb-12 relative">
          <div className="md:hidden">
            <AppHeader profile={profile} />
          </div>
          <main className="px-6 md:px-0 pt-2 md:pt-8">{children}</main>
        </div>
        <TabBar profile={profile} />
      </div>
    </DialogProvider>
  );
}
