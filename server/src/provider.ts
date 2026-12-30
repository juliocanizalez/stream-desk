import type { ChatMessage, ServerInfo, Source } from "@stream-desk/contracts";

export type ProviderEvent =
  | { type: "text"; text: string }
  | { type: "cite"; source: number }
  | { type: "end"; reason: "complete" | "length" };

export type ProviderInput = {
  messages: ChatMessage[];
  sources: Source[];
  signal: AbortSignal;
};

export type Provider = {
  info: ServerInfo;
  stream: (input: ProviderInput) => AsyncIterable<ProviderEvent>;
};

export class RefusalError extends Error {}
