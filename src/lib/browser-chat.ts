// Optional English generation for editing questions beyond the local guides.
// Only use an already installed model. Do not start a model download.
const config = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};
type Session = {
  prompt: (input: string, options: { signal: AbortSignal }) => Promise<string>;
  destroy: () => void;
};
type LocalModel = {
  availability: (options: typeof config) => Promise<string>;
  create: (
    options: typeof config & {
      signal: AbortSignal;
      initialPrompts: { role: string; content: string }[];
    },
  ) => Promise<Session>;
};
export function browserModel() {
  return (globalThis as typeof globalThis & { LanguageModel?: LocalModel }).LanguageModel;
}
export async function browserReply(
  model: LocalModel,
  question: string,
  editor: string,
  previous: { question: string; answer: string }[],
  signal: AbortSignal,
) {
  if ((await model.availability(config)) !== "available") return;
  signal.throwIfAborted();
  const session = await model.create({
    ...config,
    signal,
    initialPrompts: [
      {
        role: "system",
        content:
          "Help with video editing techniques only, in plain English. Give 2 to 4 practical sentences. Ask one clarifying question when unsure. No links, store products, orders, pricing, shell commands, personal information or credentials. You cannot see footage. Editor: " +
          (editor || "unknown"),
      },
      ...previous.slice(-3).flatMap((turn) => [
        { role: "user", content: turn.question },
        { role: "assistant", content: turn.answer.slice(0, 800) },
      ]),
    ],
  });
  try {
    const text = (await session.prompt(question, { signal })).trim();
    if (!text || /https?:\/\/|www\.|<\/?think|<script/i.test(text)) return;
    return text.slice(0, 1200);
  } finally {
    session.destroy();
  }
}
