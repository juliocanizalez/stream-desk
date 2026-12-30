import { defineConfig } from "vite";

export default defineConfig({
  build: {
    ssr: "src/main.ts",
    outDir: "../dist",
    emptyOutDir: false,
    target: "node24",
    rolldownOptions: {
      output: { entryFileNames: "server.mjs" },
    },
  },
  ssr: { noExternal: true },
});
