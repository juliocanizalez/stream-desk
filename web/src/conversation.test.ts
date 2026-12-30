import { chatRequestSchema, limits, type StreamEvent } from "@stream-desk/contracts";
import { describe, expect, it } from "vitest";
import { type Action, reducer, type Turn, toHistory } from "./conversation.ts";

const run = (...actions: Action[]) => actions.reduce(reducer, [] as Turn[]);
const ask: Action = { type: "ask", request: 1, question: "refunds?" };
const on = (request: number, event: StreamEvent): Action => ({ type: "event", request, event });
const delta = (request: number, text: string) => on(request, { type: "delta", text });
const done = (request: number) => on(request, { type: "done", reason: "complete" });
const answered = [ask, delta(1, "old answer"), done(1)];

describe("conversation", () => {
  it("keeps and marks a partial answer on stop", () => {
    const [turn] = run(ask, delta(1, "par"), { type: "stop" });
    expect(turn?.answer).toMatchObject({ text: "par", status: "stopped" });
  });

  it("ignores events that arrive after a stop", () => {
    const [turn] = run(ask, delta(1, "par"), { type: "stop" }, delta(1, "tial"), done(1));
    expect(turn?.answer).toMatchObject({ text: "par", status: "stopped" });
  });

  it("ignores events from a superseded request", () => {
    const [turn] = run(ask, { type: "stop" }, { type: "again", request: 2 }, delta(1, "stale"));
    expect(turn?.answer).toMatchObject({ text: "", status: "streaming" });
  });

  it("keeps the partial text when the stream fails", () => {
    const [turn] = run(ask, delta(1, "par"), on(1, { type: "error", message: "boom" }));
    expect(turn?.answer).toMatchObject({ text: "par", status: "failed", error: "boom" });
  });

  it("marks an answer cut off by the length limit", () => {
    const [turn] = run(ask, on(1, { type: "done", reason: "length" }));
    expect(turn?.answer.status).toBe("truncated");
  });

  it("restores the previous answer after a failed regeneration", () => {
    const [turn] = run(
      ...answered,
      { type: "again", request: 2 },
      on(2, { type: "error", message: "boom" }),
      { type: "restore" },
    );
    expect(turn?.answer).toMatchObject({ text: "old answer", status: "complete" });
    expect(turn?.previous).toBeUndefined();
  });

  it("keeps the last finished answer across repeated retries", () => {
    const [turn] = run(
      ...answered,
      { type: "again", request: 2 },
      { type: "stop" },
      { type: "again", request: 3 },
      { type: "stop" },
    );
    expect(turn?.previous?.text).toBe("old answer");
  });

  it("drops the previous answer once a new one completes", () => {
    const [turn] = run(...answered, { type: "again", request: 2 }, delta(2, "new"), done(2));
    expect(turn?.previous).toBeUndefined();
    expect(turn?.answer.text).toBe("new");
  });

  it("refuses to restart an answer that is still streaming", () => {
    const [turn] = run(ask, delta(1, "a"), { type: "again", request: 2 });
    expect(turn?.answer.request).toBe(1);
  });
});

describe("request history", () => {
  const turn = (question: string, text: string): Turn => ({
    id: 1,
    question,
    answer: { request: 1, text, sources: [], status: "complete" },
  });

  const contents = (turns: Turn[]) => toHistory(turns, "latest").map(({ content }) => content);

  it("includes earlier answers and skips blank ones", () => {
    expect(contents([turn("a", "b"), turn("c", " \n")])).toEqual(["a", "b", "c", "latest"]);
  });

  it("leaves out an answer that failed or was refused", () => {
    const failed: Turn = turn("a", "half");
    failed.answer.status = "failed";
    expect(contents([failed])).toEqual(["a", "latest"]);
  });

  it("keeps a partial answer the reader stopped", () => {
    const stopped: Turn = turn("a", "half");
    stopped.answer.status = "stopped";
    expect(contents([stopped])).toEqual(["a", "half", "latest"]);
  });

  it("stays within the server limits and starts with a user message", () => {
    const long = Array.from({ length: 15 }, () => turn("q", "a".repeat(limits.answerChars + 5)));
    const many = Array.from({ length: 30 }, () => turn("q", "a"));
    for (const turns of [long, many]) {
      const messages = toHistory(turns, "latest");
      expect(chatRequestSchema.safeParse({ messages }).error).toBeUndefined();
      expect(messages.at(-1)?.content).toBe("latest");
    }
  });
});
