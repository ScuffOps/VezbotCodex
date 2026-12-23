"use strict";
const { Client, GatewayIntentBits: I, PermissionFlagsBits: P } = require("discord.js");
const { once } = require("node:events");

let connecting;
async function connect(token) {
  const client = new Client({ intents: [I.Guilds, I.GuildVoiceStates] });
  client.on("error", () => {});
  try {
    await client.login(token);
    if (!client.isReady())
      await once(client, "clientReady", { signal: AbortSignal.timeout(12000) });
    return client;
  } catch {
    await client.destroy();
    throw Error("Voice login failed");
  }
}

async function voiceGuild(channel) {
  const token = process.env.EREN_DISCORD_TOKEN;
  if (!token) return channel.guild;
  connecting ??= connect(token).catch(error => {
    connecting = undefined;
    throw error;
  });
  const client = await connecting;
  const guild = client.guilds.cache.get(channel.guild.id);
  const vc = guild?.channels.cache.get(channel.id);
  if (!vc || client.user.id === channel.client.user.id ||
      !vc.permissionsFor(guild.members.me)?.has([P.ViewChannel, P.Connect, P.Speak]))
    throw Error("Check voice bot installation");
  return guild;
}
module.exports = { voiceGuild };
