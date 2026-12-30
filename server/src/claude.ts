import type Anthropic from "@anthropic-ai/sdk";
import { type Provider, type ProviderInput, RefusalError } from "./provider.ts";

const system = `You are the support assistant for Fernway, a fictional project-planning service.
Answer only from the help center documents in the conversation and cite them.
If they do not cover the question, say so plainly and suggest contacting support.
Keep answers short. Write plain text without Markdown.`;

function toParams({ messages, sources }: ProviderInput): Anthropic.Beta.BetaMessageParam[] {
  return messages.map((message, index) => {
    if (index < messages.length - 1 || sources.length === 0) return message;
    return {
      role: message.role,
      content: [
        ...sources.map(
          (source): Anthropic.Beta.BetaRequestDocumentBlock => ({
            type: "document",
            source: { type: "text", media_type: "text/plain", data: source.body },
            title: source.title,
            citations: { enabled: true },
          }),
        ),
        { type: "text", text: message.content },
      ],
    };
  });
}

export function claudeProvider(client: Anthropic, model: string): Provider {
  return {
    info: { provider: "claude", model },
    async *stream(input) {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 16_000,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system,
          messages: toParams(input),
        },
        { signal: input.signal },
      );
      for await (const event of stream) {
        if (event.type !== "content_block_delta") continue;
        if (event.delta.type === "text_delta") {
          yield { type: "text", text: event.delta.text };
        } else if (
          event.delta.type === "citations_delta" &&
          "document_index" in event.delta.citation
        ) {
          yield { type: "cite", source: event.delta.citation.document_index };
        }
      }
      const { stop_reason } = await stream.finalMessage();
      if (stop_reason === "refusal") throw new RefusalError("model refused");
      const cut = stop_reason === "max_tokens" || stop_reason === "model_context_window_exceeded";
      yield { type: "end", reason: cut ? "length" : "complete" };
    },
  };
}
