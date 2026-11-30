import { NextResponse } from "next/server";
import { getDashboardLayout, resetDashboardLayout, saveDashboardLayout } from "@/lib/db";
import { requireUser } from "@/lib/server";
import { DEFAULT_LAYOUT, cleanLayout, layoutSchema } from "@/lib/widgets";

/** The user's Beranda widgets; the default set until they arrange their own. */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const saved = getDashboardLayout(auth.uid);
  return NextResponse.json(
    { layout: saved === null ? DEFAULT_LAYOUT : cleanLayout(saved), custom: saved !== null },
    { headers: { "cache-control": "no-store" } },
  );
}

export async function PUT(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const body = (await req.json().catch(() => null)) as { layout?: unknown } | null;
  if (!layoutSchema.safeParse(body?.layout).success) return NextResponse.json({ error: "Susunan widget tidak valid." }, { status: 400 });
  const layout = cleanLayout(body?.layout);
  saveDashboardLayout(auth.uid, layout);
  return NextResponse.json({ layout, custom: true });
}

/** Back to the default set. */
export async function DELETE() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  resetDashboardLayout(auth.uid);
  return NextResponse.json({ layout: DEFAULT_LAYOUT, custom: false });
}
