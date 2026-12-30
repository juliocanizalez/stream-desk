import { once } from "node:events";
import { existsSync } from "node:fs";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { chatRequestSchema, limits, type Source, type StreamEvent } from "@stream-desk/contracts";
import Fastify, { type FastifyServerOptions } from "fastify";
import { articles } from "./articles.ts";
import { type Provider, RefusalError } from "./provider.ts";
import { createSearch, retrieve } from "./retrieval.ts";

export type AppOptions = {
  provider: Provider;
  publicDir?: string;
  requestsPerMinute?: number;
  streamTimeoutMs?: number;
  logger?: FastifyServerOptions["logger"];
};

const securityHeaders = {
  "content-security-policy":
    "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

const encode = ({ type, ...data }: StreamEvent) =>
  `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;

export async function buildApp({
  provider,
  publicDir,
  requestsPerMinute = 30,
  streamTimeoutMs = 60_000,
  logger = false,
}: AppOptions) {
  const search = createSearch(articles);
  const app = Fastify({
    logger,
    bodyLimit: limits.historyChars * 6,
    requestTimeout: 15_000,
    forceCloseConnections: true,
  });

  app.addHook("onSend", async (_request, reply) => {
    reply.headers(securityHeaders);
  });

  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_request, { statusCode, after }) => ({
      statusCode,
      message: `Too many requests. Try again in ${after}.`,
    }),
  });

  if (publicDir && existsSync(publicDir)) {
    await app.register(fastifyStatic, { root: publicDir });
  }

  app.get("/api/info", async () => provider.info);

  app.post(
    "/api/chat",
    { config: { rateLimit: { max: requestsPerMinute, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const parsed = chatRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ message: "The conversation is empty, malformed or too long." });
      }
      const { messages } = parsed.data;
      const sources = retrieve(search, messages);
      const disconnected = new AbortController();
      const deadline = AbortSignal.timeout(streamTimeoutMs);
      const signal = AbortSignal.any([disconnected.signal, deadline]);

      reply.hijack();
      const response = reply.raw;
      if (response.destroyed) return;
      response.on("close", () => disconnected.abort());
      response.writeHead(200, {
        ...securityHeaders,
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        "x-accel-buffering": "no",
      });
      response.flushHeaders();

      const cited = new Map<string, Source>();
      try {
        for await (const event of provider.stream({ messages, sources, signal })) {
          signal.throwIfAborted();
          let frame: StreamEvent;
          if (event.type === "text") {
            frame = { type: "delta", text: event.text };
          } else if (event.type === "end") {
            frame = { type: "done", reason: event.reason };
          } else {
            const source = sources[event.source];
            if (!source || cited.has(source.id)) continue;
            cited.set(source.id, source);
            frame = { type: "citations", sources: [...cited.values()] };
          }
          if (!response.write(encode(frame))) await once(response, "drain", { signal });
        }
      } catch (error) {
        if (disconnected.signal.aborted) {
          request.log.info("client disconnected, upstream stream cancelled");
          return;
        }
        request.log.error(
          { errorName: error instanceof Error ? error.name : "unknown" },
          "chat stream failed",
        );
        const message = deadline.aborted
          ? "The answer took too long and was stopped."
          : error instanceof RefusalError
            ? "The model declined to answer this question."
            : "The answer could not be completed. Please try again.";
        response.write(encode({ type: "error", message }));
      } finally {
        response.end();
      }
    },
  );

  return app;
}
