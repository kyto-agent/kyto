import {
  deleteChannelEcho,
  listChannelEchoes,
  setChannelEcho,
} from '@repo/db/queries';
import { env } from '@/env';
import type { ThreadHandle as Thread } from '@/harness/thread';
import type { Message } from '@/harness/types';
import { isCodeChannel } from '@/lib/code-channels';
import logger from '@/lib/logger';
import { toLogError } from '@/lib/utils/error';
import { shouldEcho } from './channel-echo-decision';

// Parrot mode: a channel where kyto answers EVERY message with one fixed line
// (`:threadparrot:`), posted as a threaded reply, with **no model turn** — the
// "tidy threading, no agent run" ask from #free-ai-informal, 2026-12-15.
//
// It is a channel-scoped row (`channel_echoes`), set by the bot owner with
// `/kyto parrot <text>` in the channel itself. The set is held in memory,
// loaded at boot, and this process is its only writer — a Postgres read per
// message in a chatty channel would otherwise be the whole cost.
//
// What it is NOT: a way to make kyto answer in a channel it was never pinged
// in. Every reply still rides on a Slack `message` event the app already
// receives (it is in the channel), through the ordinary subscribed-message
// path — see `answerThreadMessage` in bot.ts.

const MAX_REPLY_LENGTH = 200;
const DEFAULT_REPLY = ':threadparrot:';
// A DB that is down must not mean a log line per message: one attempt, then
// silence for a minute while the channel is busy.
const RELOAD_COOLDOWN_MS = 60_000;

let loaded: Map<string, string> | undefined;
let loading: Promise<Map<string, string>> | undefined;
let failedAt: number | undefined;

function echoes(): Promise<Map<string, string>> {
  if (loaded) {
    return Promise.resolve(loaded);
  }
  if (failedAt !== undefined && Date.now() - failedAt < RELOAD_COOLDOWN_MS) {
    return Promise.resolve(new Map());
  }
  loading ??= listChannelEchoes()
    .then((rows) => {
      loaded = new Map(rows.map((row) => [row.channelId, row.reply]));
      return loaded;
    })
    .catch((error: unknown) => {
      loading = undefined;
      failedAt = Date.now();
      throw error;
    });
  return loading;
}

/**
 * Load the set before the socket opens (index.ts, at boot).
 *
 * Never throws: the table arrives with a one-off `CREATE TABLE` (OPS.md), and a
 * deploy that lands before that SQL must boot with parrot mode simply off —
 * `echoes()` retries on its own after the cooldown.
 */
export async function loadChannelEchoes(): Promise<void> {
  await echoes().catch((error: unknown) => {
    logger.warn(
      toLogError(error),
      '[echo] could not load the parrot replies; parrot mode stays off for now'
    );
  });
}

async function replyFor(channelId: string): Promise<string | undefined> {
  try {
    return (await echoes()).get(channelId);
  } catch (error: unknown) {
    logger.warn(
      toLogError(error),
      '[echo] could not read the parrot replies; staying quiet for now'
    );
    return;
  }
}

/**
 * Post the channel's fixed reply instead of starting a turn. Returns whether it
 * took the message: a true here means the caller returns without a model call,
 * even if Slack refused the post (a failed post is logged, never retried as an
 * accidental turn).
 */
export async function echoInChannel({
  channelId,
  message,
  thread,
}: {
  channelId: string;
  message: Message;
  thread: Thread;
}): Promise<boolean> {
  const reply = await replyFor(channelId);
  if (reply === undefined) {
    return false;
  }
  const codeChannel = await isCodeChannel(channelId).catch(() => false);
  if (!shouldEcho({ codeChannel, message, reply })) {
    return false;
  }
  try {
    await thread.post({ markdown: reply });
  } catch (error: unknown) {
    logger.warn(
      { ...toLogError(error), channelId },
      '[echo] could not post the parrot reply'
    );
  }
  return true;
}

async function clear(channelId: string): Promise<boolean> {
  // Loaded first, so a set-then-clear can never be undone by a slow first read.
  await echoes().catch(() => new Map<string, string>());
  const removed = await deleteChannelEcho(channelId);
  loaded?.delete(channelId);
  return removed;
}

async function set({
  channelId,
  reply,
  setBy,
}: {
  channelId: string;
  reply: string;
  setBy: string;
}): Promise<void> {
  await echoes().catch(() => new Map<string, string>());
  await setChannelEcho({ channelId, reply, setBy });
  loaded?.set(channelId, reply);
}

const OFF_WORDS = new Set(['clear', 'none', 'off', 'stop']);

function describe(channelId: string, reply: string | undefined): string {
  if (reply === undefined) {
    return `parrot mode is off in <#${channelId}>. \`/kyto parrot ${DEFAULT_REPLY}\` turns it on: every message then gets that line as a threaded reply, with no model turn.`;
  }
  return `parrot mode is on in <#${channelId}>: every message that doesn't @mention me gets "${reply}" as a threaded reply, with no model turn. A ping is still a real turn. \`/kyto parrot off\` stops it.`;
}

/**
 * `/kyto parrot [text|off]` — the owner's switch, answered by the harness: the
 * ephemeral reply IS the answer, so this costs no model turn. Owner-only
 * because it makes kyto post in a channel nobody addressed it in.
 */
export async function runParrotCommand({
  channelId,
  text,
  userId,
}: {
  channelId: string;
  text: string;
  userId: string;
}): Promise<string> {
  if (!(env.OWNER_USER_ID && userId === env.OWNER_USER_ID)) {
    return '`/kyto parrot` is for the bot owner: it makes me answer every message in a channel with one fixed line.';
  }
  if (!channelId || channelId.startsWith('D')) {
    return 'parrot mode is per channel, so run this in the channel itself.';
  }
  const raw = text.trim();
  if (raw === '' || raw.toLowerCase() === 'status') {
    return describe(channelId, await replyFor(channelId));
  }
  if (OFF_WORDS.has(raw.toLowerCase())) {
    const removed = await clear(channelId).catch((error: unknown) => {
      logger.warn(toLogError(error), '[echo] could not clear the parrot reply');
      return;
    });
    if (removed === undefined) {
      return "couldn't turn parrot mode off: the database refused the write.";
    }
    return removed
      ? `parrot mode is off in <#${channelId}>.`
      : `parrot mode was already off in <#${channelId}>.`;
  }
  if (raw.length > MAX_REPLY_LENGTH) {
    return `that reply is ${raw.length} characters; parrot mode posts the same line under every message, so keep it under ${MAX_REPLY_LENGTH}.`;
  }
  if (await isCodeChannel(channelId).catch(() => false)) {
    return 'this is a code channel: i already answer every message here for real, so there is nothing to parrot.';
  }
  const failure = await set({ channelId, reply: raw, setBy: userId }).then(
    () => undefined,
    (error: unknown) => {
      logger.warn(toLogError(error), '[echo] could not save the parrot reply');
      return "couldn't save that: the database refused the write.";
    }
  );
  return failure ?? describe(channelId, raw);
}
