# Groq Code Companion — Telegram Bot

A professional **coding assistant Telegram bot** powered by Groq. Same persona and task modes as the web version, optimized for chat-based usage with proper Markdown rendering, long-reply chunking, and conversation memory.

![Node](https://img.shields.io/badge/Node-18%2B-green) ![Telegram](https://img.shields.io/badge/Telegram-Bot-blue) ![Vercel](https://img.shields.io/badge/Vercel-ready-black) ![Groq](https://img.shields.io/badge/Groq-API-orange)

## ✨ Features

- **5 task modes** — `/mode generate|debug|review|refactor|explain`
- **Code context** — `/code` then paste a snippet; it auto-attaches to your next prompts
- **Multi-language** — `/lang typescript|python|go|...`
- **Per-chat memory** — last 20 messages kept as conversation history
- **Long-reply chunking** — responses over 4096 chars split into multiple messages without breaking code blocks
- **MarkdownV2 rendering** — fenced code blocks display natively in Telegram
- **Two deployment modes** — polling (local/VPS/Docker) or webhook (Vercel/cloud)

## 🤖 1. Create your bot in Telegram

1. Open Telegram and chat with [@BotFather](https://t.me/BotFather)
2. Send `/newbot`, follow the prompts, and copy the **bot token**
3. (Optional) Set commands with `/setcommands`:
   ```
   start - Show welcome and reset
   mode - Choose task mode
   lang - Set programming language
   code - Attach code as context
   clear - Clear attached code
   reset - Reset conversation
   status - Show current settings
   help - Show help
   ```

## 🚀 2a. Run locally / on a VPS (polling mode)

```bash
npm install
cp .env.example .env
# edit .env → paste GROQ_API_KEY and TELEGRAM_BOT_TOKEN
npm start
```

Open your bot in Telegram and send `/start`.

## 🐳 2b. Docker (polling mode)

```bash
docker build -t groq-code-bot .
docker run -d --name groq-code-bot \
  -e TELEGRAM_BOT_TOKEN=xxx \
  -e GROQ_API_KEY=gsk_xxx \
  -e GROQ_MODEL=llama-3.3-70b-versatile \
  groq-code-bot
```

## ☁️ 2c. Deploy to Vercel (webhook mode)

1. Push this folder to a GitHub repo
2. Import the repo at <https://vercel.com/new>
3. Set environment variables:
   - `TELEGRAM_BOT_TOKEN`
   - `GROQ_API_KEY`
   - `GROQ_MODEL` *(optional, default `llama-3.3-70b-versatile`)*
   - `WEBHOOK_SECRET` *(any random string, recommended)*
4. Deploy — Vercel will give you a URL like `https://your-bot.vercel.app`
5. Register the webhook with Telegram (one-time, from your terminal):
   ```bash
   TOKEN="123456:ABC..."
   SECRET="your-webhook-secret"
   URL="https://your-bot.vercel.app/api/webhook"
   curl "https://api.telegram.org/bot$TOKEN/setWebhook?url=$URL&secret_token=$SECRET"
   ```
6. Confirm:
   ```bash
   curl "https://api.telegram.org/bot$TOKEN/getWebhookInfo"
   ```

> **⚠️ Vercel caveat:** serverless functions are stateless. The in-memory session store works for casual use but won't persist across cold starts. For production, swap `src/session.js` for Vercel KV / Upstash Redis.

## 💬 Usage

In Telegram, after `/start`:

```
/mode debug
/lang python
/code
```
Paste your code as the next message, then ask:
```
Why does this raise IndexError when the list is empty?
```

The bot responds with a structured answer using fenced code blocks, then keeps context across follow-up questions until you `/reset`.

## ⚙️ Environment variables

| Name | Required | Default | Description |
|---|---|---|---|
| `TELEGRAM_BOT_TOKEN` | ✅ | — | From @BotFather |
| `GROQ_API_KEY` | ✅ | — | From <https://console.groq.com/keys> |
| `GROQ_MODEL` | ❌ | `llama-3.3-70b-versatile` | Any Groq-hosted model |
| `BOT_MODE` | ❌ | `polling` | `polling` or `webhook` |
| `WEBHOOK_URL` | webhook only | — | Public base URL when self-hosting webhook mode |
| `WEBHOOK_SECRET` | ❌ | — | Random string used to verify Telegram requests |

## 🧩 Project structure

```
telegram-bot/
├── src/
│   ├── index.js          # Entry: polling or self-hosted webhook
│   ├── handlers.js       # Commands, callbacks, message handler
│   ├── groq-client.js    # Groq SDK wrapper
│   ├── persona.js        # System prompt + task-mode prompts
│   └── session.js        # Per-chat in-memory session store
├── api/
│   └── webhook.js        # Vercel serverless webhook handler
├── Dockerfile
├── vercel.json
├── .env.example
└── package.json
```

## 📄 License

MIT
