/**
 * In-memory per-chat session store.
 *
 * Stores: conversation history, current task mode, language, and pending
 * code-context awaiting attachment. Each session is keyed by chatId.
 *
 * Note: This is in-memory only. For production durability, swap this for
 * Redis/SQLite. Vercel serverless functions have ephemeral memory — use
 * Vercel KV / Upstash Redis if deploying to Vercel.
 */
const MAX_HISTORY_MESSAGES = 20; // keep last 20 messages (10 user + 10 assistant)

const sessions = new Map();

function getSession(chatId) {
  let s = sessions.get(chatId);
  if (!s) {
    s = {
      chatId,
      mode: "generate",
      language: "typescript",
      code: "",
      messages: [], // { role: 'user' | 'assistant', content: string }
      awaitingCode: false, // true after /code, next text is treated as code
    };
    sessions.set(chatId, s);
  }
  return s;
}

function addMessage(chatId, role, content) {
  const s = getSession(chatId);
  s.messages.push({ role, content });
  if (s.messages.length > MAX_HISTORY_MESSAGES) {
    s.messages = s.messages.slice(-MAX_HISTORY_MESSAGES);
  }
  return s;
}

function resetSession(chatId) {
  const s = getSession(chatId);
  s.messages = [];
  s.code = "";
  s.awaitingCode = false;
}

function setMode(chatId, mode) {
  getSession(chatId).mode = mode;
}

function setLanguage(chatId, language) {
  getSession(chatId).language = language;
}

function setCode(chatId, code) {
  const s = getSession(chatId);
  s.code = code;
  s.awaitingCode = false;
}

function clearCode(chatId) {
  getSession(chatId).code = "";
}

module.exports = {
  getSession,
  addMessage,
  resetSession,
  setMode,
  setLanguage,
  setCode,
  clearCode,
};
