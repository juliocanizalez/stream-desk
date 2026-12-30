import { z } from "zod";

z.config({ jitless: true });

export const limits = {
  questionChars: 2000,
  answerChars: 20_000,
  historyMessages: 20,
  historyChars: 40_000,
} as const;

export const chatMessageSchema = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("user"),
    content: z.string().trim().min(1).max(limits.questionChars),
  }),
  z.object({
    role: z.literal("assistant"),
    content: z.string().min(1).max(limits.answerChars),
  }),
]);

export const chatRequestSchema = z.object({
  messages: z
    .array(chatMessageSchema)
    .min(1)
    .max(limits.historyMessages)
    .refine((messages) => messages[0]?.role === "user", "history must start with a user message")
    .refine((messages) => messages.at(-1)?.role === "user", "last message must be from the user")
    .refine(
      (messages) =>
        messages.reduce((total, message) => total + message.content.length, 0) <=
        limits.historyChars,
      "history is too long",
    ),
});

export const sourceSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
});

export const streamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({ type: z.literal("citations"), sources: z.array(sourceSchema) }),
  z.object({ type: z.literal("done"), reason: z.enum(["complete", "length"]) }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);

export const serverInfoSchema = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("demo") }),
  z.object({ provider: z.literal("claude"), model: z.string() }),
]);

export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type StreamEvent = z.infer<typeof streamEventSchema>;
export type ServerInfo = z.infer<typeof serverInfoSchema>;
