/**
 * Telegram bot command + message handlers.
 *
 * Exports `register(bot)` — wires up handlers on a node-telegram-bot-api Bot
 * instance. Works for both polling and webhook deployments.
 */
const {
  getSession, addMessage, resetSession,
  setMode, setLanguage, setCode, clearCode,
} = require("./session");
const { complete } = require("./groq-client");

const MODES = ["generate", "debug", "review", "refactor", "explain"];
const LANGS = ["typescript", "javascript", "python", "go", "rust", "java", "cpp", "csharp", "sql", "bash"];
const TELEGRAM_MSG_LIMIT = 4000; // leave headroom under 4096

// ---------- helpers ----------

/**
 * Escape text for Telegram MarkdownV2. Only used outside code blocks.
 * Inside code blocks we don't escape — Telegram treats them as literal.
 */
function escapeMdV2(text) {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

/**
 * Convert Groq markdown response into Telegram-safe MarkdownV2.
 * We preserve fenced code blocks verbatim and escape the prose around them.
 */
function toTelegramMd(text) {
  const parts = [];
  const fenceRe = /```(\w*)\n?([\s\S]*?)```/g;
  let last = 0;
  let m;
  while ((m = fenceRe.exec(text)) !== null) {
    if (m.index > last) parts.push({ type: "prose", text: text.slice(last, m.index) });
    parts.push({ type: "code", lang: m[1] || "", text: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ type: "prose", text: text.slice(last) });

  return parts
    .map((p) => {
      if (p.type === "code") {
        const lang = p.lang ? p.lang : "";
        return "```" + lang + "\n" + p.text.replace(/```/g, "ʼʼʼ") + "\n```";
      }
      return escapeMdV2(p.text);
    })
    .join("");
}

/**
 * Split text into chunks under Telegram's per-message limit, preserving
 * fenced code blocks (never cut a ``` block across messages).
 */
function chunkForTelegram(text, limit = TELEGRAM_MSG_LIMIT) {
  if (text.length <= limit) return [text];

  const chunks = [];
  let remaining = text;

  while (remaining.length > limit) {
    let cut = remaining.lastIndexOf("\n\n", limit);
    if (cut < limit * 0.5) cut = remaining.lastIndexOf("\n", limit);
    if (cut < limit * 0.5) cut = limit;

    // Avoid cutting inside an open code block
    const slice = remaining.slice(0, cut);
    const fences = (slice.match(/```/g) || []).length;
    if (fences % 2 === 1) {
      // close the fence, then re-open in the next chunk
      chunks.push(slice + "\n```");
      remaining = "```\n" + remaining.slice(cut);
    } else {
      chunks.push(slice);
      remaining = remaining.slice(cut);
    }
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
}

async function sendLong(bot, chatId, text) {
  const md = toTelegramMd(text);
  const chunks = chunkForTelegram(md);
  for (const chunk of chunks) {
    try {
      await bot.sendMessage(chatId, chunk, { parse_mode: "MarkdownV2" });
    } catch (err) {
      // Fallback to plain text if MarkdownV2 parsing fails
      await bot.sendMessage(chatId, chunk.replace(/\\([_*\[\]()~`>#+\-=|{}.!\\])/g, "$1"));
    }
  }
}

function modeKeyboard() {
  return {
    inline_keyboard: [
      MODES.slice(0, 3).map((m) => ({ text: m, callback_data: `mode:${m}` })),
      MODES.slice(3).map((m) => ({ text: m, callback_data: `mode:${m}` })),
    ],
  };
}

function langKeyboard() {
  return {
    inline_keyboard: [
      LANGS.slice(0, 5).map((l) => ({ text: l, callback_data: `lang:${l}` })),
      LANGS.slice(5).map((l) => ({ text: l, callback_data: `lang:${l}` })),
    ],
  };
}

// ---------- registration ----------

function register(bot) {
  // /start
  bot.onText(/^\/start(?:@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    resetSession(chatId);
    const text =
      "👋 *Groq Code Companion*\n\n" +
      "A professional coding assistant powered by Groq's high\\-speed inference\\.\n\n" +
      "*Commands:*\n" +
      "`/mode` \\- choose task mode \\(generate, debug, review, refactor, explain\\)\n" +
      "`/lang` \\- set programming language\n" +
      "`/code` \\- attach code as context for your next prompt\n" +
      "`/clear` \\- clear attached code\n" +
      "`/reset` \\- reset conversation history\n" +
      "`/status` \\- show current settings\n" +
      "`/help` \\- show this message\n\n" +
      "Or just send a message to start coding\\!";
    await bot.sendMessage(chatId, text, { parse_mode: "MarkdownV2" });
  });

  bot.onText(/^\/help(?:@\w+)?$/, async (msg) => {
    bot.emit("text", { ...msg, text: "/start" });
    await bot.sendMessage(
      msg.chat.id,
      "Send /start to see all commands and reset your session."
    );
  });

  // /mode
  bot.onText(/^\/mode(?:@\w+)?(?:\s+(\w+))?$/, async (msg, match) => {
    const chatId = msg.chat.id;
    const arg = (match[1] || "").toLowerCase();
    if (arg && MODES.includes(arg)) {
      setMode(chatId, arg);
      await bot.sendMessage(chatId, `✅ Mode set to *${arg}*`, { parse_mode: "Markdown" });
      return;
    }
    await bot.sendMessage(chatId, "Choose a task mode:", { reply_markup: modeKeyboard() });
  });

  // /lang
  bot.onText(/^\/lang(?:@\w+)?(?:\s+(\w+))?$/, async (msg, match) => {
    const chatId = msg.chat.id;
    const arg = (match[1] || "").toLowerCase();
    if (arg && LANGS.includes(arg)) {
      setLanguage(chatId, arg);
      await bot.sendMessage(chatId, `✅ Language set to *${arg}*`, { parse_mode: "Markdown" });
      return;
    }
    await bot.sendMessage(chatId, "Choose a language:", { reply_markup: langKeyboard() });
  });

  // /code — next message will be stored as code context
  bot.onText(/^\/code(?:@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    const s = getSession(chatId);
    s.awaitingCode = true;
    await bot.sendMessage(
      chatId,
      "📋 Send your code in the next message (paste as text or in a code block). It will be attached as context for your next prompt."
    );
  });

  // /clear — clear code context
  bot.onText(/^\/clear(?:@\w+)?$/, async (msg) => {
    clearCode(msg.chat.id);
    await bot.sendMessage(msg.chat.id, "🧹 Code context cleared.");
  });

  // /reset — wipe history
  bot.onText(/^\/reset(?:@\w+)?$/, async (msg) => {
    resetSession(msg.chat.id);
    await bot.sendMessage(msg.chat.id, "🔄 Session reset. History and code context cleared.");
  });

  // /status
  bot.onText(/^\/status(?:@\w+)?$/, async (msg) => {
    const s = getSession(msg.chat.id);
    const codeInfo = s.code ? `${s.code.length} chars attached` : "none";
    const text =
      `*Current settings*\n` +
      `• Mode: \`${s.mode}\`\n` +
      `• Language: \`${s.language}\`\n` +
      `• Code context: ${codeInfo}\n` +
      `• History: ${s.messages.length} messages\n` +
      `• Model: \`${process.env.GROQ_MODEL || "llama-3.3-70b-versatile"}\``;
    await bot.sendMessage(msg.chat.id, text, { parse_mode: "Markdown" });
  });

  // Inline button callbacks
  bot.on("callback_query", async (q) => {
    const chatId = q.message.chat.id;
    const data = q.data || "";
    if (data.startsWith("mode:")) {
      const mode = data.slice(5);
      if (MODES.includes(mode)) {
        setMode(chatId, mode);
        await bot.answerCallbackQuery(q.id, { text: `Mode → ${mode}` });
        await bot.editMessageText(`✅ Mode set to *${mode}*`, {
          chat_id: chatId,
          message_id: q.message.message_id,
          parse_mode: "Markdown",
        });
      }
    } else if (data.startsWith("lang:")) {
      const lang = data.slice(5);
      if (LANGS.includes(lang)) {
        setLanguage(chatId, lang);
        await bot.answerCallbackQuery(q.id, { text: `Language → ${lang}` });
        await bot.editMessageText(`✅ Language set to *${lang}*`, {
          chat_id: chatId,
          message_id: q.message.message_id,
          parse_mode: "Markdown",
        });
      }
    } else {
      await bot.answerCallbackQuery(q.id);
    }
  });

  // Plain text → either store as code (if awaiting) or send to Groq
  bot.on("message", async (msg) => {
    if (!msg.text) return;
    if (msg.text.startsWith("/")) return; // commands handled above

    const chatId = msg.chat.id;
    const s = getSession(chatId);

    // If user just ran /code, treat this message as code context
    if (s.awaitingCode) {
      // Strip a single surrounding ```...``` if present
      let codeText = msg.text.trim();
      const fence = codeText.match(/^```(?:\w+)?\n?([\s\S]*?)\n?```$/);
      if (fence) codeText = fence[1];
      setCode(chatId, codeText);
      await bot.sendMessage(
        chatId,
        `✅ Code attached (${codeText.length} chars). Now send your prompt.`
      );
      return;
    }

    // Otherwise: treat as a prompt
    try {
      await bot.sendChatAction(chatId, "typing");
    } catch {}

    addMessage(chatId, "user", msg.text);

    try {
      const result = await complete({
        messages: s.messages,
        mode: s.mode,
        code: s.code,
        language: s.language,
      });
      addMessage(chatId, "assistant", result.text);
      await sendLong(bot, chatId, result.text);
    } catch (err) {
      console.error("Groq error:", err);
      const errMsg =
        (err && (err.error?.message || err.message)) ||
        "Failed to reach Groq. Check your GROQ_API_KEY.";
      // Remove the failed user turn so retry works cleanly
      s.messages.pop();
      await bot.sendMessage(chatId, `⚠️ Error: ${errMsg}`);
    }
  });

  // Surface polling errors
  bot.on("polling_error", (err) => console.error("polling_error:", err.message));
  bot.on("webhook_error", (err) => console.error("webhook_error:", err.message));
}

module.exports = { register, chunkForTelegram, toTelegramMd };
