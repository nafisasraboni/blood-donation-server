import { env } from "../env.js";

const DISCLAIMER =
  "This is general blood donation information, not medical advice. Please consult a healthcare professional for personal medical advice.";

const SYSTEM_PROMPT = `You are the LifeDrop blood donation assistant for users in Bangladesh.
Answer questions about blood donor eligibility, preparation before donation, the donation process,
aftercare, blood groups, and how the LifeDrop platform works.
Keep answers clear, friendly, and easy to understand. Never diagnose or prescribe.
Always include a short reminder that the user should consult a healthcare professional for personal medical advice.`;

export async function askDeepseek(message: string): Promise<string> {
  if (!env.deepseekApiKey) {
    throw new Error("DeepSeek API key is not configured");
  }

  const response = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${env.deepseekApiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: message },
      ],
      max_tokens: 600,
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    throw new Error(`DeepSeek request failed with HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const reply = data?.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error("DeepSeek returned an empty response");

  const lower = reply.toLowerCase();
  const hasDisclaimer = lower.includes("healthcare professional") || lower.includes("doctor");
  return hasDisclaimer ? reply : `${reply}\n\n${DISCLAIMER}`;
}
