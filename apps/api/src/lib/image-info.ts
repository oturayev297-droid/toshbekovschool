/**
 * Rasm turini va o'lchamini faylning O'Z baytlaridan aniqlash (e'lon qilingan mime'ga ishonilmaydi).
 * Qo'llanadi: PNG, JPEG, WebP (VP8 / VP8L / VP8X). SVG ataylab yo'q (ichida skript bo'lishi mumkin).
 */
export type ImageInfo = {
  mime: "image/png" | "image/jpeg" | "image/webp";
  width: number;
  height: number;
};

export function imageInfo(b: Buffer): ImageInfo | null {
  // PNG: 8 baytli imzo, keyin IHDR (en/bo'y — big-endian)
  if (
    b.length >= 24 &&
    b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) &&
    b.toString("ascii", 12, 16) === "IHDR"
  )
    return { mime: "image/png", width: b.readUInt32BE(16), height: b.readUInt32BE(20) };

  // JPEG: FFD8, SOFn segmentidan o'lcham
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      if (marker === 0xff) {
        i++;
        continue;
      }
      const len = b.readUInt16BE(i + 2);
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof)
        return { mime: "image/jpeg", width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      if (len < 2) return null;
      i += 2 + len;
    }
    return null;
  }

  // WebP: RIFF....WEBP
  if (
    b.length >= 30 &&
    b.toString("ascii", 0, 4) === "RIFF" &&
    b.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = b.toString("ascii", 12, 16);
    if (chunk === "VP8X")
      return {
        mime: "image/webp",
        width: 1 + b.readUIntLE(24, 3),
        height: 1 + b.readUIntLE(27, 3),
      };
    if (chunk === "VP8L" && b[20] === 0x2f) {
      const bits = b.readUInt32LE(21);
      return {
        mime: "image/webp",
        width: 1 + (bits & 0x3fff),
        height: 1 + ((bits >> 14) & 0x3fff),
      };
    }
    if (chunk === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a)
      return {
        mime: "image/webp",
        width: b.readUInt16LE(26) & 0x3fff,
        height: b.readUInt16LE(28) & 0x3fff,
      };
  }
  return null;
}
