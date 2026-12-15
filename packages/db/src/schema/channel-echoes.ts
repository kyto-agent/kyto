import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';

// Parrot mode: a channel where kyto answers every message with one fixed reply
// instead of a model turn (`:threadparrot:`, typically). Off by default; one row
// per enabled channel. See apps/bot/src/lib/channel-echo.
//
// The reply is posted as a threaded reply to the message it answers, so a busy
// channel still reads as one conversation per thread, and nothing here costs a
// model call.
export const channelEchoes = pgTable('channel_echoes', {
  channelId: text('channel_id').primaryKey(),
  // The exact text posted, verbatim: Slack mrkdwn, so `:threadparrot:` renders
  // as the emoji. `ThreadHandle.post` still strips broadcast mentions from it.
  reply: text('reply').notNull(),
  // Who turned it on: the row's custodian, and what "Your data" would erase.
  setBy: text('set_by').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type ChannelEcho = typeof channelEchoes.$inferSelect;
