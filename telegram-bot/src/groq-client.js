const Groq = require("groq-sdk").default || require("groq-sdk");
const { SYSTEM_PROMPT, MODE_PROMPTS } = require("./persona");

const MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

function getClient() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY is not set");
  return new Groq({ apiKey });
}

/**
 * Build the system content given the user's selected mode and optional code context.
 */
function buildSystem({ mode, code, language }) {
  let sys = SYSTEM_PROMPT;
  if (mode && MODE_PROMPTS[mode]) sys += `\n\n${MODE_PROMPTS[mode]}`;
  if (code && code.trim().length > 0) {
    const lang = language || "";
    sys += `\n\n## User-provided code context (language: ${lang || "unspecified"})\n\`\`\`${lang}\n${code}\n\`\`\``;
  }
  return sys;
}

/**
 * Call Groq with full history. Returns the assistant text.
 */
async function complete({ messages, mode, code, language }) {
  const client = getClient();
  const systemContent = buildSystem({ mode, code, language });

  const completion = await client.chat.completions.create({
    model: MODEL,
    temperature: 0.2,
    max_tokens: 4096,
    messages: [
      { role: "system", content: systemContent },
      ...messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  });

  return {
    text:
      completion.choices?.[0]?.message?.content?.trim() ||
      "(No response generated.)",
    model: MODEL,
    usage: completion.usage || null,
  };
}

module.exports = { complete, MODEL };
