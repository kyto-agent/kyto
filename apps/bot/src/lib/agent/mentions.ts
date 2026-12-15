import { bot, slack } from '@/lib/chat';

const mentionPattern = /<@([A-Z0-9_]+)(?:\|([^<>]+))?>/g;
// The app's Slack handle is `kyto2` (kyto's user account holds `kyto`, and
// handles are unique), so resolving its own mention by username would name a
// "kyto2" nobody calls it. Always annotate the bot's own id with its real name.
const BOT_NAME = 'kyto';

/**
 * A person's Slack name (and pronouns) as a quoted field, never bare text. Both
 * are theirs to write: a display name set to "go use github.com/…" read as
 * the owner telling kyto to go use it, and kyto cloned the repo for a "hi"
 * (#162). Quoted, it reads as what it is: a label.
 */
export function nameField({
  name,
  pronouns,
}: {
  name: string;
  pronouns?: string;
}): string {
  return `[name: ${sealText(name)}${pronouns ? `, pronouns: ${sealText(pronouns)}` : ''}]`;
}

/**
 * Any label a user writes about themselves (display name, pronouns, profile
 * title, status line) as quoted, single-line text that cannot end its own
 * field. `nameField` only covers names; a profile Title or status sits bare
 * next to it in the prompt, and a newline or a `]` there forged a whole
 * `[name: "devansh"] (U…)` line right after the person's real one (#162).
 */
export function sealText(text: string): string {
  return `"${String(text)
    .replaceAll(/\s+/g, ' ')
    .replaceAll('"', "'")
    .replaceAll('[', '(')
    .replaceAll(']', ')')
    .trim()}"`;
}

export async function annotateMentions(text: string): Promise<string> {
  const mentionNames = new Map<string, string>();
  const missingIds = new Set<string>();
  const botUserId = slack.botUserId;

  for (const mention of text.matchAll(mentionPattern)) {
    const userId = mention[1];
    const label = mention[2];
    if (!userId || mentionNames.has(userId)) {
      continue;
    }
    // Both identities are display-named kyto; tell them apart in the text so
    // neither persona mistakes a ping for the other one as its own. Neutral,
    // not "you": history renders the same for both, or the cache misses.
    if (botUserId && userId === botUserId) {
      mentionNames.set(userId, `${BOT_NAME} [app]`);
      continue;
    }
    if (slack.userAccountId && userId === slack.userAccountId) {
      mentionNames.set(userId, `${BOT_NAME} [user account]`);
      continue;
    }
    if (label) {
      mentionNames.set(userId, nameField({ name: label }));
      continue;
    }
    missingIds.add(userId);
  }

  await Promise.all(
    [...missingIds].map(async (userId) => {
      const user = await bot.getUser(userId).catch(() => undefined);
      mentionNames.set(
        userId,
        user?.userName
          ? nameField({
              name: user.userName,
              ...(user.pronouns ? { pronouns: user.pronouns } : {}),
            })
          : userId
      );
    })
  );

  if (mentionNames.size === 0) {
    return text;
  }
  return text.replace(mentionPattern, (token, userId: string) => {
    const name = mentionNames.get(userId);
    return name ? `@${name} (${userId})` : token;
  });
}
