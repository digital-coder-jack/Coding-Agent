/**
 * Entry point.
 *
 * BOT_MODE=polling  → long-polling, run as a normal Node process (local/VPS/Docker).
 * BOT_MODE=webhook  → start a tiny HTTP server that receives Telegram webhooks
 *                     (use this if you self-host webhook mode; on Vercel use api/webhook.js).
 */
require("dotenv").config();
const http = require("http");
const TelegramBot = require("node-telegram-bot-api");
const { register } = require("./handlers");

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const MODE = (process.env.BOT_MODE || "polling").toLowerCase();

if (!TOKEN) {
  console.error("❌ TELEGRAM_BOT_TOKEN is required.");
  process.exit(1);
}
if (!process.env.GROQ_API_KEY) {
  console.error("❌ GROQ_API_KEY is required.");
  process.exit(1);
}

async function main() {
  if (MODE === "polling") {
    const bot = new TelegramBot(TOKEN, { polling: true });
    register(bot);
    console.log("🤖 Groq Code Companion bot started (polling).");
    console.log(`📡 Model: ${process.env.GROQ_MODEL || "llama-3.3-70b-versatile"}`);
    return;
  }

  if (MODE === "webhook") {
    const url = process.env.WEBHOOK_URL;
    if (!url) {
      console.error("❌ WEBHOOK_URL is required when BOT_MODE=webhook");
      process.exit(1);
    }
    const port = parseInt(process.env.PORT || "3000", 10);
    const secret = process.env.WEBHOOK_SECRET || "";
    const path = `/webhook/${secret || "default"}`;

    const bot = new TelegramBot(TOKEN, { polling: false });
    register(bot);

    await bot.setWebHook(`${url.replace(/\/$/, "")}${path}`, {
      secret_token: secret || undefined,
    });
    console.log(`✅ Webhook set: ${url}${path}`);

    const server = http.createServer(async (req, res) => {
      if (req.method === "POST" && req.url === path) {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          try {
            const update = JSON.parse(body);
            bot.processUpdate(update);
          } catch (e) {
            console.error("Bad update:", e.message);
          }
          res.writeHead(200);
          res.end("ok");
        });
        return;
      }
      if (req.url === "/" || req.url === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "ok", bot: "groq-code-companion" }));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    server.listen(port, () => {
      console.log(`🤖 Bot listening on :${port} (webhook mode).`);
    });
    return;
  }

  console.error(`❌ Unknown BOT_MODE: ${MODE} (use "polling" or "webhook")`);
  process.exit(1);
}

main().catch((e) => {
  console.error("Fatal:", e);
  process.exit(1);
});
