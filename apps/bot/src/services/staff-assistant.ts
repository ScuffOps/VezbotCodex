import { z } from "zod";

const suggestion = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("answer"), body: z.string().trim().min(1).max(2700) }),
  z.object({ kind: z.literal("post"), title: z.string().trim().min(1).max(100).regex(/^[^\r\n]+$/),
    body: z.string().trim().min(1).max(3000) }),
  z.object({ kind: z.literal("poll"), question: z.string().trim().min(1).max(200),
    answers: z.array(z.string().trim().min(1).max(55)).min(2).max(10),
    hours: z.number().int().min(1).max(168) }),
]);

export type Suggestion = z.infer<typeof suggestion>;
const requests = new Map<string, number[]>();

export async function askStaff(user: string, request: string, previous?: Suggestion, context?: string) {
  const key = process.env["OPENAI_API_KEY"];
  if (!key) throw new Error("Assistant unavailable");
  const now = Date.now();
  const recent = (requests.get(user) ?? []).filter(time => now - time < 60000);
  if (recent.length >= 6) throw new Error("Rate limited");
  requests.set(user, [...recent, now]);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", signal: AbortSignal.timeout(25000),
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-5.2", store: false, max_output_tokens: 1300,
      text: { format: { type: "json_object" } },
      instructions: [
        "You are VezzyBoii, a Discord assistant for FoxFam staff. Reply in JSON only.",
        "For questions, missing details or unsupported actions use {kind:'answer',body:string up to 2700 characters}.",
        "For a draft use {kind:'post',title:single line up to 100 characters,body:1 to 3000 characters}.",
        "For a Discord poll use {kind:'poll',question:string up to 200 characters,answers:2 to 10 strings up to 55 characters each,hours:integer 1 to 168, default 24}.",
        "You can only propose new posts or single-choice polls for manual approval. Never claim actions happened.",
        "You cannot read other chats, change roles, permissions, channels, verification, pins or existing messages.",
        "Respect the supplied facts. Use concise, warm Discord formatting. Do not add pings or invent links.",
      ].join(" "),
      input: "Return JSON for this staff request. " + JSON.stringify({ context, previous, request }),
    }),
  });
  if (!response.ok) throw new Error("Assistant request failed");
  const result = z.object({ status: z.literal("completed"), output: z.array(z.object({
    type: z.string(), content: z.array(z.object({ text: z.string().optional() })).optional(),
  })) }).parse(await response.json());
  const text = result.output.find(item => item.type === "message")?.content?.[0]?.text;
  return suggestion.parse(JSON.parse(text ?? ""));
}
