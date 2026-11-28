import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./test/global-setup.ts"],
    // Bitta test bazasi — fayllar ketma-ket ishlaydi (bir-birining ma'lumotiga tegmasin)
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 120_000,
  },
});
