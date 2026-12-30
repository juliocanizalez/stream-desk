import type { StreamEvent } from "@stream-desk/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { streamChat } from "./api.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

function respond(chunks: Uint8Array[], status = 200) {
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  vi.stubGlobal("fetch", async () => new Response(body, { status }));
}

async function collect() {
  const events: StreamEvent[] = [];
  const stream = streamChat([{ role: "user", content: "hi" }], new AbortController().signal);
  for await (const event of stream) events.push(event);
  return events;
}

const bytes = (text: string) => new TextEncoder().encode(text);
const done = 'event: done\ndata: {"reason":"complete"}\n\n';

describe("chat stream", () => {
  it("decodes characters split across network chunks", async () => {
    const wire = bytes(`event: delta\ndata: {"text":"café ✓"}\n\n${done}`);
    respond(Array.from(wire, (byte) => Uint8Array.of(byte)));
    expect(await collect()).toEqual([
      { type: "delta", text: "café ✓" },
      { type: "done", reason: "complete" },
    ]);
  });

  it("ignores event types it does not know", async () => {
    respond([bytes(`event: ping\ndata: {}\n\n${done}`)]);
    expect(await collect()).toEqual([{ type: "done", reason: "complete" }]);
  });

  it("fails when the stream ends without a final event", async () => {
    respond([bytes('event: delta\ndata: {"text":"a"}\n\n')]);
    await expect(collect()).rejects.toThrow("connection was lost");
  });

  it("fails on a payload that breaks the contract", async () => {
    respond([bytes('event: delta\ndata: {"text":1}\n\n')]);
    await expect(collect()).rejects.toThrow("unreadable");
  });

  it("surfaces the server message for a rejected request", async () => {
    respond([bytes('{"message":"Too many requests."}')], 429);
    await expect(collect()).rejects.toThrow("Too many requests.");
  });

  it("reports the status when the error body is not json", async () => {
    respond([bytes("<html>bad gateway</html>")], 502);
    await expect(collect()).rejects.toThrow("status 502");
  });
});
