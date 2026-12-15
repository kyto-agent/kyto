import type { Message } from '@/harness/types';
import {
  isAddressedOnly,
  isHiddenFromBot,
  pingsGroup,
} from '@/lib/utils/message';

/**
 * Parrot mode: should this message get the channel's fixed reply instead of a
 * model turn?
 *
 * The rule mirrors the ignore rules kyto already answers with (docs/runtime/
 * bot.md), because parrot mode is a *reply* mode, not a second opinion on what
 * deserves one: anything kyto would normally stay silent about stays silent,
 * and a message that @mentions kyto is a question for kyto — it gets a real
 * turn, not the fixed line (otherwise there is no way to ask kyto anything in
 * the channel again).
 *
 * Pure on purpose: the guards are the part worth testing, and the IO around
 * them (Postgres, Slack) is not.
 */
export function shouldEcho({
  codeChannel,
  message,
  reply,
}: {
  /** A code channel already answers every message for real, in a shared sandbox. */
  codeChannel: boolean;
  message: Message;
  /** The channel's fixed reply, or undefined when parrot mode is off there. */
  reply: string | undefined;
}): boolean {
  if (reply === undefined || reply.trim().length === 0) {
    return false;
  }
  if (codeChannel) {
    return false;
  }
  if (
    message.author.userId === 'USLACKBOT' ||
    message.author.isMe === true ||
    message.author.isBot === true
  ) {
    return false;
  }
  // A ping is a question: answered by a turn, never by the fixed line.
  if (message.isMention) {
    return false;
  }
  // `##` is a side-channel for humans, `<>` says "only the agents I named",
  // and a group `@here`/`@channel` ping is people addressing a team (RFC i).
  if (
    isHiddenFromBot(message) ||
    isAddressedOnly(message) ||
    pingsGroup(message)
  ) {
    return false;
  }
  return true;
}
