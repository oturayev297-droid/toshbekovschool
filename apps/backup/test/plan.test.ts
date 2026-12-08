import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { generateX25519Identity, identityToRecipient } from "age-encryption";
import { describe, expect, it } from "vitest";
import { decryptFile, encryptFile } from "../src/crypto";
import { pgEnv } from "../src/pg";
import {
  compareCounts,
  normalizePrefix,
  objectBase,
  sanitizeError,
  selectExpired,
} from "../src/plan";
import { dirStorage, s3ConfigFromEnv } from "../src/storage";

const day = (iso: string) => new Date(`${iso}T22:00:00Z`);
const key = (iso: string, ext = "dump.age") => `${objectBase("zaxira/", day(iso))}.${ext}`;

describe("fayl nomi", () => {
  it("sana bo'yicha papka va UTC vaqt tamg'asi", () => {
    expect(objectBase("zaxira", new Date("2026-12-08T22:00:05.123Z"))).toBe(
      "zaxira/2026/12/toshbekov-2026-12-08T220005Z",
    );
    expect(normalizePrefix("/a/b")).toBe("a/b/");
    expect(normalizePrefix("")).toBe("");
  });
});

describe("30 kunlik saqlash", () => {
  const now = day("2026-12-31");
  const keys = ["2026-11-01", "2026-11-30", "2026-12-01", "2026-12-30"].flatMap((d) => [
    key(d),
    key(d, "manifest.json"),
  ]);

  it("30 kundan eskilari (dump + manifest) o'chiriladi, qolganiga tegilmaydi", () => {
    expect(selectExpired(keys, now, 30, 1)).toEqual(
      ["2026-11-01", "2026-11-30"].flatMap((d) => [key(d), key(d, "manifest.json")]).sort(),
    );
  });

  it("chegaraviy kun: aynan 30 kun oldingisi qoladi", () => {
    expect(selectExpired([key("2026-12-01")], now, 30, 0)).toEqual([]);
  });

  it("zaxira uzilib qolsa ham eng yangi keepMin tasi o'chirilmaydi", () => {
    const old = ["2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04"].map((d) => key(d));
    expect(selectExpired(old, now, 30, 3)).toEqual([key("2026-09-01")]);
  });

  it("hozirgina yuklangan fayl va begona fayllarga tegilmaydi", () => {
    const fresh = key("2026-01-01");
    expect(
      selectExpired([fresh, "zaxira/README.txt", "zaxira/boshqa-2020.dump"], now, 30, 0, [fresh]),
    ).toEqual([]);
  });
});

describe("xato matni tozalanadi", () => {
  it("ulanish satri, maxfiy kalit va parollar chiqmaydi", () => {
    const s = sanitizeError(
      new Error(
        "connect failed postgresql://u:p4ss@db.internal:5432/x AGE-SECRET-KEY-1QQQ password=hunter2",
      ),
    );
    expect(s).not.toContain("p4ss");
    expect(s).not.toContain("AGE-SECRET-KEY-1QQQ");
    expect(s).not.toContain("hunter2");
    expect(s.length).toBeLessThanOrEqual(300);
  });
  it("pgEnv parolni muhitga ajratadi (argumentda ko'rinmaydi)", () => {
    const e = pgEnv("postgresql://user:p%40ss@host:6543/db?sslmode=require");
    expect(e).toMatchObject({
      PGHOST: "host",
      PGPORT: "6543",
      PGUSER: "user",
      PGPASSWORD: "p@ss",
      PGDATABASE: "db",
      PGSSLMODE: "require",
    });
  });
});

describe("sonlarni solishtirish", () => {
  it("bir xil — farq yo'q; farq, yetishmagan va ortiqcha jadval ko'rsatiladi", () => {
    expect(compareCounts({ a: 1, b: 2 }, { a: 1, b: 2 })).toEqual([]);
    expect(compareCounts({ a: 1, b: 2 }, { a: 1, b: 3, c: 0 })).toEqual([
      "b: 2 ≠ 3",
      "c: manbada yo'q",
    ]);
    expect(compareCounts({ a: 1 }, {})).toEqual(["a: tiklangan bazada yo'q"]);
  });
});

describe("shifrlash va lokal xotira", () => {
  it("ochiq kalit bilan shifrlanadi, faqat maxfiy kalit bilan ochiladi", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "zx-test-"));
    try {
      const id = await generateX25519Identity();
      const other = await generateX25519Identity();
      const src = path.join(dir, "a.bin");
      const plain = Buffer.from("parol xeshi: $2a$10$abc".repeat(5000));
      await writeFile(src, plain);
      await encryptFile(src, path.join(dir, "a.age"), await identityToRecipient(id));
      const enc = await readFile(path.join(dir, "a.age"));
      expect(enc.includes(Buffer.from("parol xeshi"))).toBe(false);
      await decryptFile(path.join(dir, "a.age"), path.join(dir, "b.bin"), id);
      expect((await readFile(path.join(dir, "b.bin"))).equals(plain)).toBe(true);
      await expect(
        decryptFile(path.join(dir, "a.age"), path.join(dir, "c.bin"), other),
      ).rejects.toThrow();
      await expect(
        encryptFile(src, path.join(dir, "x.age"), "AGE-SECRET-KEY-1XYZ"),
      ).rejects.toThrow(/ochiq kalit|age1/);

      const st = dirStorage(path.join(dir, "store"));
      await st.put(
        "zaxira/2026/12/f.dump.age",
        path.join(dir, "a.age"),
        "application/octet-stream",
      );
      expect(await st.list("zaxira/")).toEqual(["zaxira/2026/12/f.dump.age"]);
      await st.remove(["zaxira/2026/12/f.dump.age"]);
      expect(await st.list("zaxira/")).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("xotira sozlamasi", () => {
  const r2 = {
    R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
    R2_ACCESS_KEY_ID: "a".repeat(32),
    R2_SECRET_ACCESS_KEY: "b".repeat(64),
    R2_BUCKET: "toshbekov-zaxira",
  };
  it("R2: endpoint hisob ID'dan, region auto", () => {
    expect(s3ConfigFromEnv(r2)).toEqual({
      endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
      region: "auto",
      bucket: "toshbekov-zaxira",
      accessKeyId: "a".repeat(32),
      secretAccessKey: "b".repeat(64),
    });
  });
  it("R2: hisob ID noto'g'ri yoki qiymat yo'q bo'lsa — aniq xato (qiymat chiqmaydi)", () => {
    expect(() => s3ConfigFromEnv({ ...r2, R2_ACCOUNT_ID: "cf_Token_Like_Value_123" })).toThrow(
      /R2_ACCOUNT_ID noto'g'ri/,
    );
    expect(() => s3ConfigFromEnv({ ...r2, R2_BUCKET: "" })).toThrow(/R2_BUCKET berilmagan/);
  });
  it("boshqa S3-mos xotira (B2) BACKUP_S3_* orqali", () => {
    expect(
      s3ConfigFromEnv({
        BACKUP_S3_ENDPOINT: "https://s3.eu-central-003.backblazeb2.com",
        BACKUP_S3_REGION: "eu-central-003",
        BACKUP_S3_BUCKET: "b",
        BACKUP_S3_ACCESS_KEY_ID: "k",
        BACKUP_S3_SECRET_ACCESS_KEY: "s",
      }).region,
    ).toBe("eu-central-003");
  });
});
