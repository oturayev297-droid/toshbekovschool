import { defineConfig } from "tsup";

export default defineConfig({
  // create-director — production uchun bir martalik skript (node bilan, tsx'siz)
  entry: ["src/index.ts", "src/create-director.ts"],
  format: ["esm"],
  target: "node22",
  // shared paketi TS manba sifatida keladi, shuning uchun bundle ichiga olinadi
  noExternal: ["@toshbekov/shared"],
});
