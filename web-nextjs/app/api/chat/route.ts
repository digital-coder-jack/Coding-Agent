import { NextRequest } from "next/server";
import Groq from "groq-sdk";
import { SYSTEM_PROMPT, MODE_PROMPTS } from "@/lib/persona";

// Use Node.js runtime (groq-sdk works on both, but Node is safer for streaming)
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60; // seconds — Vercel hobby limit

type ClientMessage = {
  role: "user" | "assistant";
  content: string;
};

type RequestBody = {
  messages: ClientMessage[];
  mode?: keyof typeof MODE_PROMPTS;
  code?: string;
  language?: string;
};

const MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

function jsonError(message: string, status = 500) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(req: NextRequest) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return jsonError(
      "GROQ_API_KEY is missing. Set it in your Vercel project env vars or .env.local",
      500
    );
  }

  let body: RequestBody;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body", 400);
  }

  const { messages, mode, code, language } = body;
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return jsonError("messages required", 400);
  }

  // Build system prompt: persona + optional task-mode + optional code context
  let systemContent = SYSTEM_PROMPT;
  if (mode && MODE_PROMPTS[mode]) {
    systemContent += `\n\n${MODE_PROMPTS[mode]}`;
  }
  if (code && code.trim().length > 0) {
    const lang = language || "";
    systemContent += `\n\n## User-provided code context (language: ${
      lang || "unspecified"
    })\n\`\`\`${lang}\n${code}\n\`\`\``;
  }

  const groq = new Groq({ apiKey });

  try {
    const stream = await groq.chat.completions.create({
      model: MODEL,
      temperature: 0.2,
      max_tokens: 4096,
      stream: true,
      messages: [
        { role: "system", content: systemContent },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    });

    // Convert Groq stream → SSE-like ReadableStream for the browser
    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        try {
          // Send model name as first metadata event
          controller.enqueue(
            encoder.encode(
              `event: meta\ndata: ${JSON.stringify({ model: MODEL })}\n\n`
            )
          );
          for await (const chunk of stream) {
            const delta = chunk.choices?.[0]?.delta?.content;
            if (delta) {
              controller.enqueue(
                encoder.encode(
                  `event: delta\ndata: ${JSON.stringify({ t: delta })}\n\n`
                )
              );
            }
          }
          controller.enqueue(encoder.encode(`event: done\ndata: {}\n\n`));
          controller.close();
        } catch (err: any) {
          controller.enqueue(
            encoder.encode(
              `event: error\ndata: ${JSON.stringify({
                error: err?.message || "Stream error",
              })}\n\n`
            )
          );
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err: any) {
    console.error("Groq API error:", err);
    return jsonError(
      err?.error?.message ||
        err?.message ||
        "Failed to call Groq API. Check your GROQ_API_KEY and model name."
    );
  }
}
