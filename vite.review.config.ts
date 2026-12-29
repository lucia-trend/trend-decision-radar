import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "review",
  publicDir: false,
  plugins: [react()],
  build: { outDir: "../dist-review", emptyOutDir: true },
});
