import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dumpWithCounts } from "../src/pg";

/**
 * Haqiqiy PostgreSQL bilan (ixtiyoriy): BACKUP_TEST_DATABASE_URL (+ kerak bo'lsa PG_BIN) berilsa ishlaydi.
 * Baza faqat o'qiladi (pg_dump, READ ONLY tranzaksiya).
 */
const url = process.env.BACKUP_TEST_DATABASE_URL;

describe.skipIf(!url)("dumpWithCounts (haqiqiy baza)", () => {
  it("server versiyasini qaytaradi (manifest.serverVersion bo'sh emas) va dump yaratadi", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "zx-pg-"));
    try {
      const file = path.join(dir, "db.dump");
      const r = await dumpWithCounts(url!, file);
      expect(r.serverVersion).toMatch(/^\d+(\.\d+)?/);
      expect(Object.keys(r.counts).length).toBeGreaterThan(0);
      expect((await stat(file)).size).toBeGreaterThan(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
