import { NextResponse } from "next/server";
import { getNotifications } from "@/lib/notifications";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const notifications = await getNotifications();
    return NextResponse.json(
      { notifications, fetched_at: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      { notifications: [], error: err instanceof Error ? err.message : "Erreur" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
