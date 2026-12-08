import { createReadStream, createWriteStream } from "node:fs";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadable } from "node:stream/web";
import { Decrypter, Encrypter } from "age-encryption";

/**
 * age shifrlash (X25519): serverda faqat OCHIQ kalit (age1...) bor — u bilan faqat shifrlash mumkin.
 * Ochish uchun maxfiy kalit (AGE-SECRET-KEY-1...) faqat egasida saqlanadi.
 */
export const RECIPIENT_RE = /^age1[0-9a-z]{58}$/;

export async function encryptFile(src: string, dst: string, recipient: string): Promise<void> {
  if (!RECIPIENT_RE.test(recipient))
    throw new Error("BACKUP_AGE_RECIPIENT noto'g'ri (age1... bo'lishi kerak)");
  const e = new Encrypter();
  e.addRecipient(recipient);
  const input = Readable.toWeb(createReadStream(src)) as unknown as ReadableStream<Uint8Array>;
  const out = await e.encrypt(input);
  await pipeline(
    Readable.fromWeb(out as unknown as WebReadable<Uint8Array>),
    createWriteStream(dst, { mode: 0o600 }),
  );
}

export async function decryptFile(src: string, dst: string, identity: string): Promise<void> {
  const d = new Decrypter();
  d.addIdentity(identity.trim());
  const input = Readable.toWeb(createReadStream(src)) as unknown as ReadableStream<Uint8Array>;
  const out = await d.decrypt(input);
  await pipeline(
    Readable.fromWeb(out as unknown as WebReadable<Uint8Array>),
    createWriteStream(dst, { mode: 0o600 }) as Writable,
  );
}
