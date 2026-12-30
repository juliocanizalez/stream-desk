import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { streamEventSchema } from "@stream-desk/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AppOptions, buildApp } from "./app.ts";
import { demoProvider } from "./demo.ts";
import { type Provider, type ProviderInput, RefusalError } from "./provider.ts";

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];

async function start(options: Partial<AppOptions> = {}) {
  const app = await buildApp({ provider: demoProvider({ delayMs: 0 }), ...options });
  apps.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const question = (content: string) => ({ messages: [{ role: "user", content }] });

const eventsOf = (body: string) =>
  body
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const [name, data] = block.split("\n");
      return streamEventSchema.parse({
        ...JSON.parse(data?.slice("data: ".length) ?? "{}"),
        type: name?.slice("event: ".length),
      });
    });

const fake = (stream: Provider["stream"]): Provider => ({ info: { provider: "demo" }, stream });

function hanging(seen: (input: ProviderInput) => void) {
  return fake(async function* (input) {
    seen(input);
    yield { type: "text", text: "partial" };
    await new Promise((_resolve, reject) =>
      input.signal.addEventListener("abort", () => reject(input.signal.reason)),
    );
  });
}

describe("chat endpoint", () => {
  it("streams deltas, citations and done as server-sent events", async () => {
    const app = await start();
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      payload: question("how do refunds work?"),
    });
    const events = eventsOf(response.body);
    expect(response.headers["content-type"]).toContain("text/event-stream");
    expect(events[0]?.type).toBe("delta");
    expect(events.at(-1)).toEqual({ type: "done", reason: "complete" });
    const citations = events.filter((event) => event.type === "citations").at(-1);
    expect(citations?.sources[0]?.id).toBe("refunds");
  });

  it("sends each cited source once and ignores indexes out of range", async () => {
    const app = await start({
      provider: fake(async function* () {
        yield { type: "cite", source: 0 };
        yield { type: "cite", source: 0 };
        yield { type: "cite", source: 99 };
        yield { type: "end", reason: "complete" };
      }),
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      payload: question("refunds"),
    });
    expect(eventsOf(response.body).map(({ type }) => type)).toEqual(["citations", "done"]);
  });

  it("rejects an invalid conversation with 400 before calling the provider", async () => {
    const stream = vi.fn();
    const app = await start({ provider: fake(stream) });
    const response = await app.inject({ method: "POST", url: "/api/chat", payload: question(" ") });
    expect(response.statusCode).toBe(400);
    expect(stream).not.toHaveBeenCalled();
  });

  it("rejects a non-json body with 400", async () => {
    const app = await start();
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      headers: { "content-type": "text/plain" },
      payload: "hello",
    });
    expect(response.statusCode).toBe(400);
  });

  it("rejects an oversized body with 413", async () => {
    const app = await start();
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      payload: question("a".repeat(300_000)),
    });
    expect(response.statusCode).toBe(413);
  });

  it("limits requests per client with 429", async () => {
    const app = await start({ requestsPerMinute: 2 });
    const send = (remoteAddress: string) =>
      app.inject({ method: "POST", url: "/api/chat", payload: question("hi"), remoteAddress });
    await send("10.0.0.1");
    await send("10.0.0.1");
    const blocked = await send("10.0.0.1");
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().message).toContain("Too many requests");
    expect((await send("10.0.0.2")).statusCode).toBe(200);
  });

  it("aborts the provider when the client disconnects", async () => {
    let upstream: AbortSignal | undefined;
    const app = await start({
      provider: hanging((input) => {
        upstream = input.signal;
      }),
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const controller = new AbortController();
    const response = await fetch(`${address}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(question("refunds")),
      signal: controller.signal,
    });
    await response.body?.getReader().read();
    expect(upstream?.aborted).toBe(false);
    controller.abort();
    await vi.waitFor(() => expect(upstream?.aborted).toBe(true));
  });

  it("never calls the provider for a client that left before streaming began", async () => {
    const stream = vi.fn();
    const app = await start({ provider: fake(stream) });
    let waiting = false;
    let released = false;
    app.addHook("preHandler", async (_request, reply) => {
      waiting = true;
      await once(reply.raw, "close");
      released = true;
    });
    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const controller = new AbortController();
    const request = fetch(`${address}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(question("refunds")),
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(waiting).toBe(true));
    controller.abort();
    await expect(request).rejects.toThrow();
    await vi.waitFor(() => expect(released).toBe(true));
    await new Promise((resolve) => setImmediate(resolve));
    expect(stream).not.toHaveBeenCalled();
  });

  it("ends a stalled answer with an error event after the timeout", async () => {
    const app = await start({ provider: hanging(() => {}), streamTimeoutMs: 20 });
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      payload: question("refunds"),
    });
    expect(eventsOf(response.body)).toEqual([
      { type: "delta", text: "partial" },
      { type: "error", message: "The answer took too long and was stopped." },
    ]);
  });

  it("reports a provider failure without leaking its message", async () => {
    const app = await start({
      provider: fake(async function* () {
        yield { type: "text", text: "partial" };
        throw new Error("secret upstream detail");
      }),
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      payload: question("refunds"),
    });
    expect(response.body).not.toContain("secret");
    expect(eventsOf(response.body).at(-1)?.type).toBe("error");
  });

  it("tells the user when the model declines", async () => {
    const app = await start({
      provider: fake(async function* () {
        yield { type: "text", text: "" };
        throw new RefusalError();
      }),
    });
    const response = await app.inject({
      method: "POST",
      url: "/api/chat",
      payload: question("refunds"),
    });
    expect(eventsOf(response.body).at(-1)).toEqual({
      type: "error",
      message: "The model declined to answer this question.",
    });
  });
});

describe("server", () => {
  it("reports which provider is answering", async () => {
    const app = await start();
    expect((await app.inject("/api/info")).json()).toEqual({ provider: "demo" });
  });

  it("serves the built client with security headers", async () => {
    const publicDir = await mkdtemp(join(tmpdir(), "stream-desk-"));
    await writeFile(join(publicDir, "index.html"), "<title>desk</title>");
    const app = await start({ publicDir });
    const response = await app.inject("/");
    expect(response.body).toBe("<title>desk</title>");
    expect(response.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    await rm(publicDir, { recursive: true });
  });
});
