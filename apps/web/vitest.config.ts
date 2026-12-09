import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["test/**/*.test.{ts,tsx}"],
    // CSS module klass nomlari testda o'qiladigan bo'lsin (masalan, "quote")
    css: { include: /.+/, modules: { classNameStrategy: "non-scoped" } },
  },
});
