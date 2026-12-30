import { setTimeout } from "node:timers/promises";
import type { Source } from "@stream-desk/contracts";
import type { Provider, ProviderEvent } from "./provider.ts";

const words = (text: string): ProviderEvent[] =>
  text.split(/(?<=\s)/).map((word) => ({ type: "text", text: word }));

function script([first, second]: Source[]): ProviderEvent[] {
  if (!first) {
    return words(
      "I could not find anything about that in the Fernway help center. Try asking about billing, refunds, plan changes, passwords, members or data export.",
    );
  }
  const answer: ProviderEvent[] = [
    ...words(`From the article "${first.title}":\n\n${first.body}`),
    { type: "cite", source: 0 },
  ];
  if (second) {
    answer.push(
      ...words(`\n\nRelated, from "${second.title}": ${second.body.split(/(?<=\.) /)[0]}`),
      { type: "cite", source: 1 },
    );
  }
  return answer;
}

export function demoProvider({ delayMs = 30 } = {}): Provider {
  return {
    info: { provider: "demo" },
    async *stream({ sources, signal }) {
      for (const event of script(sources)) {
        await setTimeout(delayMs, undefined, { signal });
        yield event;
      }
      yield { type: "end", reason: "complete" };
    },
  };
}
