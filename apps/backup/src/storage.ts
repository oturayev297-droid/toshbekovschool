import { createReadStream } from "node:fs";
import { copyFile, mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";

/** Tashqi xotira: S3-mos (Backblaze B2, Cloudflare R2, ...) yoki lokal papka (faqat sinov uchun) */
export interface Storage {
  put(key: string, file: string, contentType: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
  remove(keys: string[]): Promise<void>;
  get(key: string, file: string): Promise<void>;
}

export type S3Config = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export function s3Storage(c: S3Config): Storage {
  const client = new S3Client({
    endpoint: c.endpoint,
    region: c.region,
    forcePathStyle: true,
    credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey },
    // B2/R2 yangi "checksum" sarlavhalarini to'liq qo'llamaydi — faqat talab qilinganda
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return {
    async put(key, file, contentType) {
      const { size } = await stat(file);
      await client.send(
        new PutObjectCommand({
          Bucket: c.bucket,
          Key: key,
          Body: createReadStream(file),
          ContentLength: size,
          ContentType: contentType,
        }),
      );
    },
    async list(prefix) {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const r = await client.send(
          new ListObjectsV2Command({ Bucket: c.bucket, Prefix: prefix, ContinuationToken: token }),
        );
        for (const o of r.Contents ?? []) if (o.Key) keys.push(o.Key);
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
    async remove(keys) {
      // B2 DeleteObjects'ni qo'llaydi; 1000 tadan bo'lib
      for (let i = 0; i < keys.length; i += 1000) {
        const r = await client.send(
          new DeleteObjectsCommand({
            Bucket: c.bucket,
            Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
          }),
        );
        if (r.Errors?.length) throw new Error(`${r.Errors.length} ta eski fayl o'chirilmadi`);
      }
    },
    async get(key, file) {
      const r = await client.send(new GetObjectCommand({ Bucket: c.bucket, Key: key }));
      await pipeline(r.Body as Readable, createWriteStream(file, { mode: 0o600 }));
    },
  };
}

/** Lokal papka — faqat lokal sinov uchun (BACKUP_STORAGE=dir) */
export function dirStorage(root: string): Storage {
  const full = (key: string) => path.join(root, ...key.split("/"));
  return {
    async put(key, file) {
      await mkdir(path.dirname(full(key)), { recursive: true });
      await copyFile(file, full(key));
    },
    async list(prefix) {
      const out: string[] = [];
      const walk = async (dir: string, rel: string) => {
        let entries;
        try {
          entries = await readdir(dir, { withFileTypes: true });
        } catch {
          return;
        }
        for (const e of entries) {
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (e.isDirectory()) await walk(path.join(dir, e.name), r);
          else if (r.startsWith(prefix)) out.push(r);
        }
      };
      await walk(root, "");
      return out.sort();
    },
    async remove(keys) {
      for (const k of keys) await rm(full(k), { force: true });
    },
    async get(key, file) {
      await copyFile(full(key), file);
    },
  };
}

/**
 * Xotira sozlamasi env'dan. Asosiy — Cloudflare R2: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
 * R2_SECRET_ACCESS_KEY, R2_BUCKET (endpoint https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com, region "auto").
 * Boshqa S3-mos xotira (masalan Backblaze B2) uchun: BACKUP_S3_ENDPOINT, BACKUP_S3_REGION,
 * BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY.
 */
export function s3ConfigFromEnv(e: NodeJS.ProcessEnv = process.env): S3Config {
  const v = (n: string) => {
    const x = e[n]?.trim();
    if (!x) throw new Error(`${n} berilmagan`);
    return x;
  };
  if (e.R2_ACCOUNT_ID?.trim()) {
    const account = v("R2_ACCOUNT_ID");
    if (!/^[a-f0-9]{32}$/i.test(account)) throw new Error("R2_ACCOUNT_ID noto'g'ri formatda");
    return {
      endpoint: `https://${account}.r2.cloudflarestorage.com`,
      region: "auto",
      bucket: v("R2_BUCKET"),
      accessKeyId: v("R2_ACCESS_KEY_ID"),
      secretAccessKey: v("R2_SECRET_ACCESS_KEY"),
    };
  }
  return {
    endpoint: v("BACKUP_S3_ENDPOINT"),
    region: e.BACKUP_S3_REGION?.trim() || "auto",
    bucket: v("BACKUP_S3_BUCKET"),
    accessKeyId: v("BACKUP_S3_ACCESS_KEY_ID"),
    secretAccessKey: v("BACKUP_S3_SECRET_ACCESS_KEY"),
  };
}
