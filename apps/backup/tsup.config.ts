import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  // Bitta mustaqil fayl: konteynerda node_modules yo'q (postgres:18-alpine + nodejs)
  format: ["cjs"],
  target: "node22",
  platform: "node",
  noExternal: [/.*/],
  external: ["pg-native"],
  clean: true,
});
