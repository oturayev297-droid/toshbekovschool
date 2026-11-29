import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Monorepo: ildizdagi .env (NEXT_PUBLIC_API_URL va boshqalar) web uchun ham yuklanadi
const rootEnv = resolve(import.meta.dirname, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

/**
 * Production (Vercel): API_PROXY_TARGET=https://<api-domen> — brauzer `/api/*` ni web domenining
 * o'ziga yuboradi, Vercel uni API'ga uzatadi (cookie birinchi tomon, Safari'da ham ishlaydi).
 */
const proxyTarget = process.env.API_PROXY_TARGET?.replace(/\/+$/, "");
if (proxyTarget && !/^https?:\/\//.test(proxyTarget))
  throw new Error("API_PROXY_TARGET http(s):// bilan boshlanishi kerak");

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@toshbekov/shared"],
  poweredByHeader: false,
  env: proxyTarget ? { NEXT_PUBLIC_API_PROXY: "1" } : {},
  async rewrites() {
    return proxyTarget ? [{ source: "/api/:path*", destination: `${proxyTarget}/api/:path*` }] : [];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
