import { describe, expect, it } from "vitest";
import { createSseParser } from "./sse.ts";

const wire = 'event: delta\ndata: {"text":"a"}\n\nevent: done\ndata: {}\n\n';
const expected = [
  { event: "delta", data: '{"text":"a"}' },
  { event: "done", data: "{}" },
];

describe("sse parser", () => {
  it("parses the same events however the stream is split", () => {
    for (const source of [wire, wire.replaceAll("\n", "\r\n"), wire.replaceAll("\n", "\r")]) {
      for (let cut = 0; cut <= source.length; cut++) {
        const parse = createSseParser();
        const messages = [...parse(source.slice(0, cut)), ...parse(source.slice(cut))];
        const trailing = source.endsWith("\r") ? parse(":\n") : [];
        expect([...messages, ...trailing]).toEqual(expected);
      }
    }
  });

  it("parses events delivered one character at a time", () => {
    const parse = createSseParser();
    expect([...wire].flatMap(parse)).toEqual(expected);
  });

  it("joins multiple data lines with newlines", () => {
    expect(createSseParser()("data: one\ndata: two\n\n")).toEqual([
      { event: "message", data: "one\ntwo" },
    ]);
  });

  it("ignores comments and unknown fields", () => {
    expect(createSseParser()(": keep-alive\n\nid: 4\ndata: x\n\n")).toEqual([
      { event: "message", data: "x" },
    ]);
  });

  it("holds back an event that never terminates", () => {
    expect(createSseParser()('event: delta\ndata: {"text":"half"}\n')).toEqual([]);
  });
});
