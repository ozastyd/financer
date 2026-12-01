import { NextResponse, type NextRequest } from "next/server";
import { bad, parseBody } from "@/lib/api";
import { isValidDate } from "@/lib/date";
import { getCategory, insertOwned, newId, transactionsPage } from "@/lib/db";
import { fxUnavailableMessage, resolveAmount, withoutFlag } from "@/lib/convert";
import { FxUnavailable } from "@/lib/fx";
import { categoryError } from "@/lib/rules";
import { transactionInput } from "@/lib/schemas";
import { dbError, requireUser } from "@/lib/server";

/** A query parameter cut to a sane length (they are only ever compared or searched). */
const capped = (v: string | null, max: number) => (v == null ? null : v.slice(0, max));

/** One page of the user's transaction list, newest first. */
export async function GET(req: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const q = req.nextUrl.searchParams;
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  if (!isValidDate(from) || !isValidDate(to)) return bad("Tanggal tidak valid.");
  const type = q.get("type");
  const rows = transactionsPage(auth.uid, {
    from,
    to,
    type: type === "income" || type === "expense" ? type : null,
    query: capped(q.get("query"), 120),
    cursorDate: capped(q.get("cursor_date"), 40),
    cursorCreated: capped(q.get("cursor_created"), 40),
    cursorId: capped(q.get("cursor_id"), 40),
    limit: Number(q.get("limit") ?? 30),
  });
  return NextResponse.json(rows);
}

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const input = await parseBody(req, transactionInput);
  if (input instanceof NextResponse) return input;

  const err = categoryError(getCategory(auth.uid, input.category_id), input.type);
  if (err) return bad(err);

  const row = withoutFlag(input);
  let money;
  try {
    money = await resolveAmount(auth.uid, input);
  } catch (e) {
    if (e instanceof FxUnavailable) return bad(fxUnavailableMessage(auth.uid), 503);
    throw e;
  }
  const id = newId();
  try {
    insertOwned("transactions", auth.uid, { id, ...row, ...money });
  } catch (e) {
    return dbError(e);
  }
  return NextResponse.json({ id }, { status: 201 });
}
