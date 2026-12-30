import { defineConfig } from "vite";

export default defineConfig({
  build: {
    ssr: "src/main.ts",
    outDir: "../dist",
    emptyOutDir: false,
    target: "node24",
    license: { fileName: "server-licenses.md" },
    rolldownOptions: {
      output: { entryFileNames: "server.mjs", codeSplitting: false },
    },
  },
  ssr: { noExternal: true },
});
