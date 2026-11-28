import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Monorepo: ildizdagi .env (NEXT_PUBLIC_API_URL va boshqalar) web uchun ham yuklanadi
const rootEnv = resolve(import.meta.dirname, "../../.env");
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@toshbekov/shared"],
};

export default nextConfig;
