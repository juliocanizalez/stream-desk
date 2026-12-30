import { describe, expect, it } from "vitest";
import { articles } from "./articles.ts";
import { demoProvider } from "./demo.ts";
import type { ProviderEvent, ProviderInput } from "./provider.ts";

const provider = demoProvider({ delayMs: 0 });

async function collect(input: Partial<ProviderInput>) {
  const events: ProviderEvent[] = [];
  const full = { messages: [], sources: [], signal: new AbortController().signal, ...input };
  for await (const event of provider.stream(full)) events.push(event);
  return events;
}

const textOf = (events: ProviderEvent[]) =>
  events.map((event) => (event.type === "text" ? event.text : "")).join("");

describe("demo provider", () => {
  it("answers the same way for the same sources", async () => {
    const sources = articles.slice(0, 2);
    expect(await collect({ sources })).toEqual(await collect({ sources }));
  });

  it("quotes and cites the retrieved articles", async () => {
    const events = await collect({ sources: articles.slice(0, 2) });
    expect(textOf(events)).toContain(articles[0]?.body);
    expect(events.filter(({ type }) => type === "cite")).toEqual([
      { type: "cite", source: 0 },
      { type: "cite", source: 1 },
    ]);
    expect(events.at(-1)).toEqual({ type: "end", reason: "complete" });
  });

  it("says it found nothing and cites nothing without sources", async () => {
    const events = await collect({});
    expect(textOf(events)).toContain("could not find");
    expect(events.some(({ type }) => type === "cite")).toBe(false);
  });

  it("stops producing text once aborted", async () => {
    const controller = new AbortController();
    const seen: ProviderEvent[] = [];
    const run = async () => {
      const input = { messages: [], sources: articles, signal: controller.signal };
      for await (const event of provider.stream(input)) {
        seen.push(event);
        controller.abort();
      }
    };
    await expect(run()).rejects.toThrow();
    expect(seen).toHaveLength(1);
  });
});
