import { describe, expect, it } from "vitest";
import { articles } from "./articles.ts";
import { createSearch, retrieve } from "./retrieval.ts";

const search = createSearch(articles);
const ids = (query: string) => search(query).map(({ id }) => id);

describe("help center search", () => {
  it("ranks the matching article first", () => {
    expect(ids("How do I reset my password?")[0]).toBe("password");
    expect(ids("can I get a refund on an annual plan")[0]).toBe("refunds");
    expect(ids("export my data as csv")[0]).toBe("export");
  });

  it("returns nothing for an unrelated question", () => {
    expect(ids("what is the weather on mars")).toEqual([]);
  });

  it("returns nothing for an empty or stop-word-only query", () => {
    expect(ids("")).toEqual([]);
    expect(ids("how do I do this?")).toEqual([]);
  });

  it("returns at most three articles", () => {
    expect(search("plan billing settings subscription").length).toBeLessThanOrEqual(3);
  });

  it("falls back to the previous question for a vague follow-up", () => {
    const hits = retrieve(search, [
      { role: "user", content: "refund policy" },
      { role: "assistant", content: "..." },
      { role: "user", content: "and how long?" },
    ]);
    expect(hits[0]?.id).toBe("refunds");
  });

  it("prefers the latest question when it matches on its own", () => {
    const hits = retrieve(search, [
      { role: "user", content: "refund policy" },
      { role: "assistant", content: "..." },
      { role: "user", content: "reset password" },
    ]);
    expect(hits[0]?.id).toBe("password");
  });
});
