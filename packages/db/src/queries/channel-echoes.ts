import { desc, eq } from 'drizzle-orm';
import { db } from '../client';
import { type ChannelEcho, channelEchoes } from '../schema/channel-echoes';

/** Every channel with parrot mode on (loaded once at boot; see lib/channel-echo). */
export function listChannelEchoes(): Promise<ChannelEcho[]> {
  return db.select().from(channelEchoes).orderBy(desc(channelEchoes.updatedAt));
}

export async function setChannelEcho({
  channelId,
  reply,
  setBy,
}: {
  channelId: string;
  reply: string;
  setBy: string;
}): Promise<void> {
  const now = new Date();
  await db
    .insert(channelEchoes)
    .values({ channelId, reply, setBy, updatedAt: now })
    .onConflictDoUpdate({
      set: { reply, setBy, updatedAt: now },
      target: channelEchoes.channelId,
    });
}

/** Returns whether there was one to delete. */
export async function deleteChannelEcho(channelId: string): Promise<boolean> {
  const rows = await db
    .delete(channelEchoes)
    .where(eq(channelEchoes.channelId, channelId))
    .returning({ channelId: channelEchoes.channelId });
  return rows.length > 0;
}
