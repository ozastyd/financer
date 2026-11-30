import { NextResponse } from "next/server";
import { z } from "zod";
import { bad, parseBody } from "@/lib/api";
import { deleteOwnedTransactions, getCategory, insertOwned, newId, tx } from "@/lib/db";
import { type Resolved, fxUnavailableMessage, resolveAmount, withoutFlag } from "@/lib/convert";
import { FxUnavailable } from "@/lib/fx";
import { categoryError } from "@/lib/rules";
import { transactionInput } from "@/lib/schemas";
import { dbError, requireUser } from "@/lib/server";

// Saves several transactions at once (from a scanned receipt split or a bank
// statement), all or nothing.
const body = z.object({ items: z.array(transactionInput).min(1, "Tidak ada transaksi untuk disimpan").max(300, "Maksimal 300 transaksi sekali simpan") });

export async function POST(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const input = await parseBody(req, body);
  if (input instanceof NextResponse) return input;

  for (const item of input.items) {
    const err = categoryError(getCategory(auth.uid, item.category_id), item.type);
    if (err) return bad(err);
  }
  let money: Resolved[];
  try {
    money = await Promise.all(input.items.map((item) => resolveAmount(auth.uid, item)));
  } catch (e) {
    if (e instanceof FxUnavailable) return bad(fxUnavailableMessage(auth.uid), 503);
    throw e;
  }
  const ids = input.items.map(() => newId());
  try {
    tx(() => {
      input.items.forEach((item, i) => insertOwned("transactions", auth.uid, { id: ids[i], ...withoutFlag(item), ...money[i] }));
    });
  } catch (e) {
    return dbError(e);
  }
  return NextResponse.json({ saved: ids.length, ids }, { status: 201 });
}

/** Undo of a batch save: removes the given transactions (only the caller's own). */
const undoBody = z.object({ ids: z.array(z.string().uuid()).min(1).max(300) });

export async function DELETE(req: Request) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const input = await parseBody(req, undoBody);
  if (input instanceof NextResponse) return input;
  try {
    return NextResponse.json({ removed: deleteOwnedTransactions(auth.uid, input.ids) });
  } catch (e) {
    return dbError(e, "Gagal membatalkan. Coba lagi.");
  }
}
