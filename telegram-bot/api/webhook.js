/**
 * Vercel serverless function for Telegram webhooks.
 *
 * Deploy this folder to Vercel, then set the Telegram webhook to:
 *   https://<your-vercel-domain>/api/webhook
 *
 * Required env vars on Vercel:
 *   TELEGRAM_BOT_TOKEN
 *   GROQ_API_KEY
 *   GROQ_MODEL                (optional)
 *   WEBHOOK_SECRET            (optional but recommended)
 *
 * After deploy, register the webhook (one-time, from your laptop):
 *   curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook?url=https://<your-vercel-domain>/api/webhook&secret_token=$WEBHOOK_SECRET"
 *
 * ⚠️ Caveat: Vercel serverless functions are stateless. The in-memory session
 * store in src/session.js will not persist across cold starts. For production
 * Telegram bots on Vercel, plug in Vercel KV / Upstash Redis (see comments in
 * src/session.js). For light personal use it's fine.
 */
const TelegramBot = require("node-telegram-bot-api");
const { register } = require("../src/handlers");

let bot = null;
function getBot() {
  if (!bot) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) throw new Error("TELEGRAM_BOT_TOKEN missing");
    bot = new TelegramBot(token, { polling: false });
    register(bot);
  }
  return bot;
}

module.exports = async (req, res) => {
  // Validate Telegram secret token if configured
  const expected = process.env.WEBHOOK_SECRET;
  if (expected) {
    const got = req.headers["x-telegram-bot-api-secret-token"];
    if (got !== expected) {
      res.status(401).json({ error: "bad secret" });
      return;
    }
  }

  if (req.method !== "POST") {
    res.status(200).json({ status: "ok", bot: "groq-code-companion" });
    return;
  }

  try {
    const update = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    getBot().processUpdate(update);
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error("webhook error:", e);
    res.status(200).json({ ok: false, error: e.message }); // 200 so Telegram doesn't retry-storm
  }
};
