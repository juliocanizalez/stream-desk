import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.tsx";

type Exchange = {
  messages: { role: string; content: string }[];
  signal: AbortSignal;
  emit: (event: string, data: object) => Promise<void>;
};

let exchanges: Exchange[] = [];
let rejectNext: Response | undefined;

const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

async function fakeFetch(url: string, init?: RequestInit) {
  if (url === "/api/info") return Response.json({ provider: "demo" });
  if (rejectNext) {
    const response = rejectNext;
    rejectNext = undefined;
    return response;
  }
  const signal = init?.signal as AbortSignal;
  let stream: ReadableStreamDefaultController;
  const body = new ReadableStream({
    start(controller) {
      stream = controller;
      signal.addEventListener("abort", () => controller.error(signal.reason));
    },
  });
  exchanges.push({
    messages: JSON.parse(String(init?.body)).messages,
    signal,
    async emit(event, data) {
      const wire = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      stream.enqueue(new TextEncoder().encode(wire));
      await settle();
    },
  });
  return new Response(body);
}

beforeEach(() => {
  exchanges = [];
  rejectNext = undefined;
  vi.stubGlobal("fetch", fakeFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your question" });
const button = (name: string) => screen.getByRole("button", { name });
const text = (content: string) => screen.queryByText(content, { selector: ".answer-text" });

async function setup() {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByText("Demo mode");
  return user;
}

async function ask(user: ReturnType<typeof userEvent.setup>, question = "refunds?") {
  await user.type(box(), `${question}{Enter}`);
  const exchange = exchanges.at(-1);
  if (!exchange) throw new Error("no request was sent");
  return exchange;
}

const delta = (exchange: Exchange, value: string) => exchange.emit("delta", { text: value });
const done = (exchange: Exchange) => exchange.emit("done", { reason: "complete" });

describe("chat", () => {
  it("shows an empty state with suggestions that send a question", async () => {
    const user = await setup();
    await user.click(button("How do refunds work?"));
    expect(exchanges[0]?.messages).toEqual([{ role: "user", content: "How do refunds work?" }]);
    expect(document.activeElement).toBe(box());
  });

  it("streams an answer and lists its sources", async () => {
    const user = await setup();
    const exchange = await ask(user);
    expect(screen.getByText("Searching the help center…")).toBeDefined();
    await delta(exchange, "Within ");
    await delta(exchange, "30 days.");
    await exchange.emit("citations", { sources: [{ id: "r", title: "Refunds", body: "Policy." }] });
    await done(exchange);
    expect(text("Within 30 days.")).not.toBeNull();
    expect(screen.getByText("Refunds", { selector: "summary" })).toBeDefined();
    expect(button("Regenerate")).toBeDefined();
  });

  it("renders markup in model output as plain text", async () => {
    const user = await setup();
    const exchange = await ask(user);
    const hostile = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    await delta(exchange, hostile);
    expect(text(hostile)).not.toBeNull();
    expect(document.querySelector(".answer img, .answer script")).toBeNull();
  });

  it("aborts the request on stop and keeps the partial answer", async () => {
    const user = await setup();
    const exchange = await ask(user);
    await delta(exchange, "Partial");
    await user.click(button("Stop"));
    expect(exchange.signal.aborted).toBe(true);
    expect(text("Partial")).not.toBeNull();
    expect(screen.getByText("Stopped. This answer is incomplete.")).toBeDefined();
    expect(exchanges).toHaveLength(1);
    expect(document.activeElement).toBe(box());
  });

  it("stops with the escape key", async () => {
    const user = await setup();
    const exchange = await ask(user);
    await user.keyboard("{Escape}");
    expect(exchange.signal.aborted).toBe(true);
    expect(button("Retry")).toBeDefined();
  });

  it("retries a failed answer with the same history", async () => {
    const user = await setup();
    const first = await ask(user);
    await delta(first, "Half");
    await first.emit("error", { message: "The answer could not be completed." });
    expect(screen.getByRole("alert").textContent).toContain("could not be completed");
    expect(text("Half")).not.toBeNull();
    await user.click(button("Retry"));
    expect(exchanges[1]?.messages).toEqual(first.messages);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the server message when the request is rejected", async () => {
    const user = await setup();
    rejectNext = Response.json({ message: "Too many requests." }, { status: 429 });
    await user.type(box(), "refunds?{Enter}");
    expect((await screen.findByRole("alert")).textContent).toBe("Too many requests.");
    expect(button("Retry")).toBeDefined();
  });

  it("regenerates the last answer and can restore the previous one", async () => {
    const user = await setup();
    const first = await ask(user);
    await delta(first, "First version.");
    await done(first);
    await user.click(button("Regenerate"));
    expect(text("First version.")).toBeNull();
    await user.click(button("Stop"));
    await user.click(button("Restore previous answer"));
    expect(text("First version.")).not.toBeNull();
    expect(button("Regenerate")).toBeDefined();
  });

  it("sends earlier answers as history and offers retry only on the last turn", async () => {
    const user = await setup();
    const first = await ask(user);
    await delta(first, "Yes.");
    await done(first);
    const second = await ask(user, "and then?");
    await done(second);
    expect(second.messages.map(({ role }) => role)).toEqual(["user", "assistant", "user"]);
    expect(screen.getAllByRole("button", { name: "Regenerate" })).toHaveLength(1);
  });

  it("clears the conversation and aborts the running request", async () => {
    const user = await setup();
    const exchange = await ask(user);
    await user.click(button("New conversation"));
    expect(exchange.signal.aborted).toBe(true);
    expect(screen.getByRole("heading", { name: "How can we help?" })).toBeDefined();
  });

  it("announces the finished answer to screen readers", async () => {
    const user = await setup();
    const exchange = await ask(user);
    await delta(exchange, "Sure thing.");
    await done(exchange);
    const log = screen.getByRole("log");
    expect(within(log).getByText("Sure thing.")).toBeDefined();
    expect(within(log).getByText("Answer complete.")).toBeDefined();
  });
});

describe("composer", () => {
  it("adds a line on shift+enter without sending", async () => {
    const user = await setup();
    await user.type(box(), "one{Shift>}{Enter}{/Shift}two");
    expect(box().value).toBe("one\ntwo");
    expect(exchanges).toHaveLength(0);
  });

  it("ignores enter while an input method is composing", async () => {
    const user = await setup();
    await user.type(box(), "にほん");
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
    fireEvent.keyDown(box(), { key: "Enter", keyCode: 229 });
    await settle();
    expect(exchanges).toHaveLength(0);
  });

  it("does not send a blank question", async () => {
    const user = await setup();
    await user.type(box(), "   {Enter}");
    expect(exchanges).toHaveLength(0);
  });

  it("keeps the draft when enter is pressed during a stream", async () => {
    const user = await setup();
    await ask(user);
    await user.type(box(), "next{Enter}");
    expect(box().value).toBe("next");
    expect(exchanges).toHaveLength(1);
  });
});

describe("autoscroll", () => {
  function fakePage() {
    const page = document.documentElement;
    const metrics = { scrollTop: 0, scrollHeight: 1000, clientHeight: 500 };
    for (const key of ["scrollHeight", "clientHeight"] as const) {
      Object.defineProperty(page, key, { configurable: true, get: () => metrics[key] });
    }
    Object.defineProperty(page, "scrollTop", {
      configurable: true,
      get: () => metrics.scrollTop,
      set: (value: number) => {
        metrics.scrollTop = Math.min(value, metrics.scrollHeight - metrics.clientHeight);
      },
    });
    return metrics;
  }

  it("follows new text until the reader scrolls up, then offers a way back", async () => {
    const metrics = fakePage();
    const user = await setup();
    const exchange = await ask(user);
    metrics.scrollHeight = 1200;
    await delta(exchange, "one ");
    expect(metrics.scrollTop).toBe(700);

    metrics.scrollTop = 200;
    fireEvent.scroll(window);
    metrics.scrollHeight = 1500;
    await delta(exchange, "two ");
    expect(metrics.scrollTop).toBe(200);

    await user.click(button("Jump to latest"));
    expect(metrics.scrollTop).toBe(1000);
    metrics.scrollHeight = 1600;
    await delta(exchange, "three");
    expect(metrics.scrollTop).toBe(1100);
  });

  it("does not pull the reader back when text arrives before the scroll event", async () => {
    const metrics = fakePage();
    const user = await setup();
    const exchange = await ask(user);
    await delta(exchange, "one ");
    metrics.scrollTop = 100;
    metrics.scrollHeight = 1400;
    await delta(exchange, "two");
    expect(metrics.scrollTop).toBe(100);
    await waitFor(() => expect(button("Jump to latest")).toBeDefined());
  });
});
