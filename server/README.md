# MCP server

Lets Claude, ChatGPT or any MCP client act as the teacher. In a conversation, it reads the learner's mistakes and sends cards and reading texts to the app.

| Tool | What it does |
| --- | --- |
| `get_progress` | Reads the level, goal, recent mistakes, hard cards and studied sentences |
| `add_cards` | Adds up to 20 cards to a deck, skipping sentences the learner already has |
| `add_text` | Adds a reading text with comprehension questions |

## How it works

1. The app creates a connection and gets a random address, `https://<your-server>/mcp/<token>`.
2. The learner adds that address to Claude or ChatGPT as a custom MCP server, with no authentication.
3. While the app is open, it sends a summary of the progress and collects new cards every minute.

The full history, the recordings and the API keys stay on the learner's device. The server keeps only the latest summary and the deliveries the app has not collected, for up to 180 days without use.

There are no accounts. **The address works like a password:** anyone who has it can read the summary and add cards. The database stores only a hash of the token, but hosting logs may show full addresses. Disconnecting in the app erases the data and disables the address.

## Deploy to Vercel

1. Import this repository in Vercel and set **Root Directory** to `server`.
2. In **Storage**, add an Upstash Redis database and connect it to the project. It creates `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Redeploy, then put the project's address in `config.js`, at the root of the repository.

## Test

```bash
npm install
npm test
```

The tests use an in-memory store and the official MCP client.
