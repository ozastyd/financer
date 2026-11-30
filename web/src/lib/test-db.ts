// Test helper: point lib/db at a fresh temporary SQLite file.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function freshDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), "financer-test-"));
  const path = join(dir, "financer.db");
  process.env.DATABASE_PATH = path;
  const g = globalThis as unknown as { __financerDb?: { close(): void } };
  g.__financerDb?.close();
  g.__financerDb = undefined;
  return path;
}

export function resetDbHandle() {
  const g = globalThis as unknown as { __financerDb?: { close(): void } };
  g.__financerDb?.close();
  g.__financerDb = undefined;
}
