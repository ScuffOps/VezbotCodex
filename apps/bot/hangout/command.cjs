const { LIVE, PREP } = require("./modes.cjs");
const { manageMemory } = require("./icebreakers.cjs");
const { selectVoiceModel } = require("./diagnostics.cjs");
const { voiceGuild } = require("./voice-client.cjs");
const { Room, data, rooms } = require("./hangout.cjs");
const V = require("@discordjs/voice");
const { ChannelType, PermissionFlagsBits: P } = require("discord.js");
async function execute(i) {
  const sub = i.options.getSubcommand(),
    g = i.guild,
    ch = g?.members.cache.get(i.user.id)?.voice.channel,
    r = rooms.get(g?.id);
  const reply = (content) => i.reply({ content, ephemeral: true });
  if (g && i.options.getSubcommandGroup(false) === "memory")
    return manageMemory(i, sub);
  if(sub==="stats" && g?.id==="1091629618307551282" && i.user.id===process.env.HANGOUT_VERI_ID){
    const active=r && ch?.id===r.ch.id;
    const content=!active?"":r.modes.live?("ScuffCast · UTC clip candidates\n"+r.modes.producer.report()).slice(0,1900):
      ("Veri’s petty statistics · "+([...r.social.context.counts].map(([p,n])=>p+" × "+n).join(" · ")||"No qualifying phrases yet.")).slice(0,1900);
    return require("./budget-panel.cjs").panel(i,content);
  }
  if (!ch || ch.type !== ChannelType.GuildVoice)
    return reply("Join a regular server VC first.");
  if (g.id !== "1091629618307551282")
    return reply("Hangouts are available in FoxFam.");
  if (r && ch.id !== r.ch.id)
    return reply("A hangout is already active elsewhere.");
  if (i.options.getSubcommandGroup(false) === "notes")
    return reply(r ? r.notes.control(i.user.id, sub) : "No active session.");
  if (sub === "stats") {
    if (!r) return reply("No active session.");
    if (r.modes.live && [process.env.HANGOUT_VERI_ID,"489297994110468096"].includes(i.user.id))
      return reply(("ScuffCast • UTC clip candidates (this call)\n"+r.modes.producer.report()).slice(0,1900));
    const counts = [...r.social.context.counts].map(([phrase, count]) => phrase + " × " + count);
    return reply(["Veri’s petty statistics · this call", ...(counts.length ? counts : ["No qualifying phrases yet."])].join("\n"));
  }
  if (sub === "clip") {
    if (i.user.id !== process.env.HANGOUT_VERI_ID)
      return reply("Only Veri can save Eren’s replies.");
    if (!r?.lastClip)
      return reply("No recent reply. Try within 60 seconds of Eren finishing a line.");
    return i.reply({
      ephemeral: true,
      files: [{ attachment: r.lastClip, name: "Daddy-Eren-" + Date.now() + ".wav" }],
    });
  }
  if (sub === "status")
    return reply(
      "App " +
        i.client.user.tag +
        " (" +
        i.client.user.id +
        ") • " +
        (r
          ? (r.paused ? "paused" : "connected") +
            " • " +
            (r.textOnly ? "chat" : "voice + chat") +
            " • " + r.selection.model + "\nJoin test: " + r.selection.report +
            "\nWeb search • "+(r.webStatus||require("./conversation.cjs").health.state) +
            " • notes " + (r.notes.session?.ready ? "active" : r.notes.session ? "waiting" : "off") +
            "\nLast issues since join or resume\n" +
            r.diagnostics.summary() +
            (r.modes.live ? "\nLIVE • "+r.modes.chatStatus() + " • eyes " + r.modes.vision.state + " • replay " + (Date.now()-r.modes.producer.lastPoll<15000?"connected":"offline") :
              r.modes.prep ? "\nScuffPrep • "+(r.modes.casual?"casual":"manager") : "")
          : "offline"),
    );
  if (r && sub === "hush") {
    r.hush();
    return reply("Quiet. For once.");
  }
  if (r && sub === "pause") {
    r.pause();
    return reply("Listening and playback stopped. Session context cleared.");
  }
  if (
    !i.memberPermissions.has(P.ManageGuild) &&
    !i.memberPermissions.has(P.ModerateMembers)
  )
    return reply("A moderator can control this session.");
  if (sub === "join") {
    if ([LIVE,PREP].includes(ch.id) && i.user.id!==process.env.HANGOUT_VERI_ID)
      return reply("Veri starts this room.");
    if (r || V.getVoiceConnection(g.id)) return reply("Already connected.");
    if (
      ["VOICE_ENABLED", "VOICE_GROUP_ENABLED"].some((k) =>
        /^(false|off|0)$/i.test(process.env[k] || ""),
      )
    )
      return reply("Group voice is disabled in Railway.");
    if (!process.env.OPENAI_API_KEY || !process.env.ELEVENLABS_API_KEY)
      return reply("Voice provider keys missing.");
    if (
      !ch
        .permissionsFor(g.members.me)
        .has([P.ViewChannel, P.SendMessages])
    )
      return reply(
        "I need View Channel and Send Messages here.",
      );
    await i.deferReply({ ephemeral: true });
    let c;
    try {
      const speaker = await voiceGuild(ch);
      if (!speaker.channels.cache.get(ch.id)?.permissionsFor(speaker.members.me)?.has([P.Connect, P.Speak]))
        return i.editReply("Voice bot needs Connect and Speak.");
      const selection = await selectVoiceModel();
      if (!selection.model) return i.editReply("No conversation model passed the join test. " + selection.report);
      await ch.send({
        content: "Eren is joining as an AI. While active I process VC speech via ElevenLabs and conversation including VC chat via OpenAI. Anyone here can use /hangout pause or /hangout hush.\n\nOptional memory: click once to let OpenAI summarize your icebreaker and follow-up answers. I keep up to six short details for future group calls in this server. Review with /hangout memory show or erase and disable with /hangout memory forget.",
        components: [{ type: 1, components: [
          { type: 2, style: 1, label: "Remember my answers", custom_id: "hangout:remember" },
        ] }],
      });
      if (i.member.voice.channelId !== ch.id || V.getVoiceConnection(g.id))
        return i.editReply("Channel changed or occupied. Try again.");
      c = V.joinVoiceChannel({
        channelId: ch.id,
        guildId: g.id,
        adapterCreator: speaker.voiceAdapterCreator,
        selfDeaf: false,
        selfMute: false,
      });
      c.on("error", () => {});
      await V.entersState(c, V.VoiceConnectionStatus.Ready, 15000);
      if (!ch.members.has(i.user.id) || speaker.members.me.voice.channelId !== ch.id)
        throw Error();
      const room=new Room(ch,c,speaker.members.me.id,selection);
      rooms.set(g.id,room);
      const cohosting=room.modes.autoJoin();
      return i.editReply("Connected with " + selection.model + (cohosting ? ". Twitch co-host on. Say “Eren, stop reading” to turn chat off" : "") + ". No wake word needed. Speech is unverified. Use /hangout status for private diagnostics.");
    } catch {
      if (c && c.state.status !== V.VoiceConnectionStatus.Destroyed)
        c.destroy();
      return i.editReply(
        "Could not join. Check voice bot login, installation, permissions and UDP connectivity.",
      );
    }
  }
  if (!r) return reply("No active session.");
  if (sub === "leave") {
    r.close();
    return reply("Disconnected.");
  }
  if (sub === "resume") {
    if (!r.paused) return reply("Already listening.");
    await ch.send(
      "AI listening is resuming for voice and this chat. Use /hangout pause to stop.",
    );
    r.paused = false;
  }
  if (sub === "speak" || sub === "text") {
    r.interrupt();
    r.textOnly = sub === "text";
    if (r.textOnly) r.modes.stop();
  }
  return reply("Updated. Use /hangout status to check.");
}
module.exports = { data, execute };
