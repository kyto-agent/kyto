# ThreadParrot

A tiny Slack bot. Once it's in a channel, every human message in that channel gets
one reply: `:threadparrot: `. It ignores bots (including itself, so no loop), edits,
joins and other non-message events, and it spaces posts ~1.1s apart per channel to
stay under Slack's rate limit.

## Make the app (about 2 minutes)

1. Go to https://api.slack.com/apps -> **Create New App** -> **From an app manifest**.
2. Pick your workspace, then paste the contents of `manifest.json` (it already sets the
   bot user, the `chat:write` / `channels:history` / `groups:history` scopes, the
   `message.channels` + `message.groups` events, and Socket Mode).
3. **Install App** -> **Install to Workspace** -> Allow. That gives you the bot token `xoxb-...`
   (Basic Information -> App Credentials / OAuth & Permissions).
4. **Basic Information** -> **App-Level Tokens** -> **Generate Token and Scopes**, name it
   anything, add the `connections:write` scope, Generate. That gives the `xapp-...` token.

## Run it

```bash
npm install
SLACK_BOT_TOKEN=xoxb-... SLACK_APP_TOKEN=xapp-... npm start
```

Then in Slack: `/invite @ThreadParrot` in whatever channel you want it in. It replies to
everything from then on. It only works while this process is running (Socket Mode means no
public URL or server setup needed, but something has to stay on).

## Options

- `THREAD_REPLY=false` posts a top-level message instead of a thread reply (default is a
  thread reply).
- `ONLY_CHANNEL=C0123ABCD` restricts it to one channel id even if it's invited to more.

## Files

- `bot.js` the bot
- `test.js` `npm test`, runs the real handler against a fake Slack client (loop guard,
  subtypes, thread replies, queue)
- `manifest.json` paste this when creating the app
