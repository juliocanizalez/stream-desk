import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { articles } from "./articles.ts";
import { claudeProvider } from "./claude.ts";
import { type ProviderEvent, type ProviderInput, RefusalError } from "./provider.ts";

const frame = (event: { type: string } & Record<string, unknown>) =>
  `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;

function reply(stopReason: string, deltas: object[] = []) {
  return [
    frame({
      type: "message_start",
      message: {
        id: "msg_test",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-6",
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    }),
    frame({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }),
    ...deltas.map((delta) => frame({ type: "content_block_delta", index: 0, delta })),
    frame({ type: "content_block_stop", index: 0 }),
    frame({
      type: "message_delta",
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 5 },
    }),
    frame({ type: "message_stop" }),
  ].join("");
}

function setup(body: string) {
  const sent: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  const client = new Anthropic({
    apiKey: "test-key",
    maxRetries: 0,
    fetch: async (url, init) => {
      sent.push({
        url: String(url),
        headers: new Headers(init?.headers),
        body: JSON.parse(String(init?.body)),
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    },
  });
  return { sent, provider: claudeProvider(client, "claude-opus-5-6") };
}

const input = (overrides: Partial<ProviderInput> = {}): ProviderInput => ({
  messages: [{ role: "user", content: "refunds?" }],
  sources: articles.slice(0, 2),
  signal: new AbortController().signal,
  ...overrides,
});

async function collect(stream: AsyncIterable<ProviderEvent>) {
  const events: ProviderEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

describe("claude provider", () => {
  it("sends the sources as citable documents with refusal fallbacks enabled", async () => {
    const { sent, provider } = setup(reply("end_turn"));
    await collect(provider.stream(input()));
    expect(sent[0]?.headers.get("anthropic-beta")).toContain("server-side-fallback-2026-07-01");
    expect(sent[0]?.body).toMatchObject({
      model: "claude-opus-5-6",
      stream: true,
      fallbacks: "default",
      messages: [
        {
          role: "user",
          content: [
            { type: "document", title: articles[0]?.title, citations: { enabled: true } },
            { type: "document", title: articles[1]?.title },
            { type: "text", text: "refunds?" },
          ],
        },
      ],
    });
  });

  it("sends a plain question when nothing was retrieved", async () => {
    const { sent, provider } = setup(reply("end_turn"));
    await collect(provider.stream(input({ sources: [] })));
    expect(sent[0]?.body.messages).toEqual([{ role: "user", content: "refunds?" }]);
  });

  it("maps text and citation deltas to provider events", async () => {
    const citation = {
      type: "char_location",
      cited_text: "x",
      document_index: 1,
      document_title: "Refunds",
      start_char_index: 0,
      end_char_index: 1,
    };
    const { provider } = setup(
      reply("end_turn", [
        { type: "text_delta", text: "Yes." },
        { type: "citations_delta", citation },
      ]),
    );
    expect(await collect(provider.stream(input()))).toEqual([
      { type: "text", text: "Yes." },
      { type: "cite", source: 1 },
      { type: "end", reason: "complete" },
    ]);
  });

  it("reports an answer cut off by the token limit", async () => {
    const { provider } = setup(reply("max_tokens"));
    expect(await collect(provider.stream(input()))).toEqual([{ type: "end", reason: "length" }]);
  });

  it("throws on a refusal", async () => {
    const { provider } = setup(reply("refusal"));
    await expect(collect(provider.stream(input()))).rejects.toBeInstanceOf(RefusalError);
  });

  it("aborts the upstream request when the signal aborts", async () => {
    const controller = new AbortController();
    let upstream: AbortSignal | null | undefined;
    const client = new Anthropic({
      apiKey: "test-key",
      maxRetries: 0,
      fetch: async (_url, init) => {
        upstream = init?.signal;
        const open = new ReadableStream({
          start(stream) {
            const start = reply("end_turn", [{ type: "text_delta", text: "Yes" }]).split(
              "event: content_block_stop",
            )[0];
            stream.enqueue(new TextEncoder().encode(start));
            init?.signal?.addEventListener("abort", () => stream.error(init.signal?.reason));
          },
        });
        return new Response(open, { headers: { "content-type": "text/event-stream" } });
      },
    });
    const provider = claudeProvider(client, "claude-opus-5-6");
    const run = async () => {
      for await (const _event of provider.stream(input({ signal: controller.signal }))) {
        controller.abort();
      }
    };
    await expect(run()).rejects.toThrow();
    expect(upstream?.aborted).toBe(true);
  });
});
