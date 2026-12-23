import { ChannelType, type Client } from "discord.js";
import { prisma } from "@vezbot/database";
import { createLogger } from "@vezbot/discord";
import { closeDuePolls } from "./poll.service";

const log = createLogger({ service: "scheduler" });

export function startScheduler(client: Client): () => void {
  let running = false;
  let stopped = false;
  async function tick() {
    if (running || stopped || !client.isReady()) return;
    running = true;
    try {
      const cutoff = new Date(Date.now() - 5 * 60_000);
      const where = { sent: false, remindAt: { lte: new Date() }, attempts: { lt: 5 }, OR: [{ claimedAt: null }, { claimedAt: { lt: cutoff } }] };
      const reminders = await prisma.reminder.findMany({ where, take: 20, orderBy: { remindAt: "asc" } });
      for (const reminder of reminders) {
        if (stopped) break;
        const claim = await prisma.reminder.updateMany({ where: { ...where, id: reminder.id }, data: { claimedAt: new Date(), attempts: { increment: 1 } } });
        if (!claim.count) continue;
        // A failed DM may retry, but never replay a reminder in voice on retry.
        if (reminder.id.startsWith("vc1_") && reminder.attempts === 0) {
          void Promise.resolve().then(() =>
            require("../../hangout/reminders.cjs").announce(reminder, require("../../hangout/hangout.cjs").rooms)
          ).catch(() => log.warn("Voice reminder unavailable"));
        }
        const voiceRequest = /^(vc1|dm1)_/.test(reminder.id);
        try {
          const payload = { content: `Reminder for <@${reminder.userId}>\n${reminder.message}`, allowedMentions: { parse: [] as [], users: [reminder.userId] }, nonce: reminder.id, enforceNonce: true };
          if (reminder.channelId) {
            if (!reminder.guildId) throw new Error("Channel reminder has no server.");
            const guild = await client.guilds.fetch(reminder.guildId);
            const channel = await guild.channels.fetch(reminder.channelId);
            if (!channel || channel.type !== ChannelType.GuildText) throw new Error("Reminder channel is unavailable.");
            await guild.members.fetch(reminder.userId);
            await channel.send(payload);
          } else {
            const user = await client.users.fetch(reminder.userId);
            if (voiceRequest && !await prisma.reminder.findUnique({ where: { id: reminder.id }, select: { id: true } })) continue;
            await user.send(payload);
          }
          const result = { where: { id: reminder.id }, data: { sent: true, claimedAt: null, lastError: null } };
          if (voiceRequest) await prisma.reminder.updateMany(result);
          else await prisma.reminder.update(result);
          log.info({ reminderId: reminder.id }, "Reminder delivered");
        } catch {
          const result = { where: { id: reminder.id }, data: { lastError: "Delivery failed. Check channel permissions, membership, or DM availability." } };
          if (voiceRequest) await prisma.reminder.updateMany(result);
          else await prisma.reminder.update(result);
          log.warn({ reminderId: reminder.id }, "Reminder delivery failed; retry is delayed five minutes (maximum five attempts)");
        }
      }
    } catch (error) {
      log.error({ error }, "Reminder scheduler failed");
    }
    try { await closeDuePolls(client); } catch (error) { log.warn({ error }, "Scheduled poll closure failed; will retry"); }
    running = false;
  }
  const timer = setInterval(() => { void tick(); }, 15_000);
  timer.unref();
  void tick();
  return () => { stopped = true; clearInterval(timer); };
}
