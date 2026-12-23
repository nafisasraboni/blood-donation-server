import { env } from "../env.js";

const SYSTEM_PROMPT = `You are a helpful blood donation assistant for a Blood Donation platform.
Answer questions about blood donation: donor eligibility, preparation, the donation process,
aftercare, blood groups, and how the platform works. Keep answers clear, short, and easy to understand.
Always add a short note that users should consult a healthcare professional for personal medical advice.`;

export async function askDeepseek(message: string): Promise<string> {
  const res = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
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
  });
  const data = (await res.json()) as any;
  return data?.choices?.[0]?.message?.content || "Sorry, I could not generate a response.";
}
