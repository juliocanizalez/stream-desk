import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { buildApp } from "./app.ts";
import { claudeProvider } from "./claude.ts";
import { demoProvider } from "./demo.ts";

const { ANTHROPIC_API_KEY, ANTHROPIC_MODEL, HOST, PORT } = process.env;

const app = await buildApp({
  provider: ANTHROPIC_API_KEY
    ? claudeProvider(
        new Anthropic({ apiKey: ANTHROPIC_API_KEY }),
        ANTHROPIC_MODEL || "claude-opus-5-6",
      )
    : demoProvider(),
  publicDir: join(import.meta.dirname, "public"),
  logger: true,
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close());
}

await app.listen({ host: HOST || "127.0.0.1", port: Number(PORT || 8787) });
