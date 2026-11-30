import { NextResponse } from "next/server";
import { exportRows, getUserCurrency } from "@/lib/db";
import { todayJakarta } from "@/lib/date";
import { exportCsv } from "@/lib/export";
import { requireUser } from "@/lib/server";

/** Everything the user recorded as a CSV file (opens in Excel and Google Sheets). */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  return new NextResponse(exportCsv(exportRows(auth.uid), getUserCurrency(auth.uid)), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="financer-${todayJakarta()}.csv"`,
      "cache-control": "no-store",
    },
  });
}
