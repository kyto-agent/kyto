// ThreadParrot: replies to every human message in a channel with ":threadparrot: "
const http = require("http");
const { App } = require("@slack/bolt");

const REPLY = ":threadparrot: ";
// Set THREAD_REPLY=false to post top-level instead of in a thread.
const IN_THREAD = process.env.THREAD_REPLY !== "false";

function isHumanMessage(event) {
  if (!event || event.type !== "message") return false;
  if (event.subtype) return false; // edits, joins, bot_message, channel_join, etc.
  if (event.bot_id) return false; // any bot, including this one (loop guard)
  if (!event.user) return false;
  if (!event.channel) return false;
  return true;
}

// One post at a time per channel: chat.postMessage allows ~1 message/sec per
// channel, and a burst of messages would otherwise 429.
const queues = new Map();
function enqueue(channel, task) {
  const prev = queues.get(channel) || Promise.resolve();
  const next = prev
    .then(task)
    .catch((err) => console.error("post failed:", err && err.data ? err.data : err))
    .then(() => new Promise((r) => setTimeout(r, 1100)));
  queues.set(channel, next);
  return next;
}

function makeHandler(client) {
  return async function handleMessage({ event }) {
    if (!isHumanMessage(event)) return;
    if (process.env.ONLY_CHANNEL && event.channel !== process.env.ONLY_CHANNEL) return;
    const payload = { channel: event.channel, text: REPLY };
    if (IN_THREAD) payload.thread_ts = event.thread_ts || event.ts;
    enqueue(event.channel, () => client.chat.postMessage(payload));
  };
}

function createApp() {
  const app = new App({
    token: process.env.SLACK_BOT_TOKEN,
    appToken: process.env.SLACK_APP_TOKEN,
    socketMode: true,
  });
  const handler = makeHandler(app.client);
  app.message(handler); // all message.* events the bot is subscribed to
  return app;
}

// Only used when PORT is set: some SaaS platforms expect an HTTP port to probe.
function startHealthServer(port = process.env.PORT || 3000) {
  if (!port) return null;
  const server = http.createServer((req, res) => {
    if (req.url === "/" || req.url.startsWith("/health")) {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
    } else {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
    }
  });
  server.listen(port, () => console.log(`health server listening on ${port}`));
  return server;
}

module.exports = { createApp, makeHandler, isHumanMessage, startHealthServer, REPLY };

const HAS_TOKENS = !!(process.env.SLACK_BOT_TOKEN && process.env.SLACK_APP_TOKEN);

if (require.main === module) {
  // a transient Slack/socket error shouldn't take the container down with a stack trace
  process.on("unhandledRejection", (err) => {
    console.error("unhandled rejection:", (err && err.message) || err);
  });
  process.on("uncaughtException", (err) => {
    console.error("uncaught exception:", (err && err.stack) || err);
    process.exit(1);
  });

  startHealthServer();
  if (!HAS_TOKENS) {
    console.log("waiting for SLACK_BOT_TOKEN and SLACK_APP_TOKEN; set them and restart this container");
    module.exports.idle = true;
  } else {
  const app = createApp();
  (async () => {
    await app.start();
    console.log("threadparrot is running (socket mode). Add it to a channel with /invite.");
  })().catch((err) => {
    console.error("failed to start:", err.message);
    process.exit(1);
  });
  }
}
