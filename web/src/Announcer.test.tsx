import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Announcer, completeSentences } from "./Announcer.tsx";
import type { Answer } from "./conversation.ts";

const answer = (text: string, status: Answer["status"] = "streaming"): Answer => ({
  request: 1,
  text,
  sources: [],
  status,
});

const spoken = () =>
  [...screen.getByRole("log").children].map((line) => line.textContent ?? "").join(" | ");

describe("announcer", () => {
  it("cuts text at the last finished sentence", () => {
    expect(completeSentences("One. Two? Thr")).toBe("One. Two? ");
    expect(completeSentences("no boundary yet")).toBe("");
  });

  it("announces whole sentences once, then the remainder and the outcome", () => {
    const view = render(<Announcer answer={answer("")} />);
    view.rerender(<Announcer answer={answer("First one. Sec")} />);
    view.rerender(<Announcer answer={answer("First one. Second")} />);
    expect(spoken()).toBe("Looking up an answer. | First one.");
    view.rerender(<Announcer answer={answer("First one. Second", "complete")} />);
    expect(spoken()).toBe("Looking up an answer. | First one. | Second | Answer complete.");
  });

  it("leaves failures to the visible alert", () => {
    const view = render(<Announcer answer={answer("")} />);
    view.rerender(<Announcer answer={answer("", "failed")} />);
    expect(spoken()).toBe("Looking up an answer.");
  });
});
