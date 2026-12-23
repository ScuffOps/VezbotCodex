import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import { scuffcastConfig } from "@vezbot/config";
import {
  transcribe,
  UserError,
  resolveSource,
} from "../../services/scuffcast.service";
import { draft, kit } from "../../services/scuffcast-copy.service";

export const data = new SlashCommandBuilder()
  .setName("scuffcast")
  .setDescription(
    "Create a clip kit or open the studio. Sends audio and text to OpenAI.",
  )
  .setDMPermission(false)
  .addBooleanOption((o) =>
    o.setName("dashboard").setDescription("Open the shared Veri + Rex editor"),
  )
  .addBooleanOption((o) =>
    o
      .setName("review")
      .setDescription(
        "Share this draft, captions and thumbnails in the Veri + Rex studio",
      ),
  )
  .addBooleanOption((o) =>
    o
      .setName("setup")
      .setDescription(
        "Veri only: show private n8n credential and editor lookup",
      ),
  )
  .addAttachmentOption((o) =>
    o
      .setName("file")
      .setDescription("Attach one video or audio file (up to 12 min)"),
  )
  .addStringOption((o) =>
    o
      .setName("link")
      .setDescription("Direct HTTPS media URL from an approved host"),
  )
  .addStringOption((o) =>
    o
      .setName("drive")
      .setDescription("Google Drive file link shared with the bot"),
  )
  .addStringOption((o) =>
    o
      .setName("notes")
      .setDescription("Optional series, episode, topic or spelling notes")
      .setMaxLength(600),
  );

let busy = false;
export async function execute(i: ChatInputCommandInteraction): Promise<void> {
  const cfg = scuffcastConfig();
  const deny = async (content: string) => {
    await i.reply({ content, ephemeral: true });
  };
  const owner = !!i.guild && i.user.id === cfg.owner;
  if (owner && i.options.getBoolean("setup")) {
    await i.deferReply({ ephemeral: true });
    const names = cfg.users
      .map(
        (id) =>
          i.guild!.members.cache.get(id)?.user.username ??
          "Membership not cached",
      )
      .join(", ");
    await i.editReply({
      content: [
        "Private setup • Do not share this message. Save the key in n8n Header Auth as X-ScuffCast-Key.",
        cfg.workflowKey || "Key unavailable",
        "Guild " + i.guildId,
        names || "No editors configured.",
      ].join("\n"),
      allowedMentions: { parse: [] },
    });
    return;
  }
  if (
    !owner &&
    (!i.guild ||
      !cfg.users.includes(i.user.id) ||
      (cfg.guild
        ? cfg.guild !== i.guildId
        : !cfg.owner ||
          !(await i.guild.members.fetch(cfg.owner).catch(() => null))))
  )
    return deny("ScuffCast is restricted to configured editors.");
  const studio = require("../../../scuffcast/studio.cjs");
  if (i.options.getBoolean("dashboard"))
    return deny(
      "Open your [private editing dashboard](" +
        studio.ticket(i.user.id) +
        "). Single use, expires in two minutes. Keep this link private.",
    );
  const review = i.options.getBoolean("review") ? {} : undefined;
  if (!cfg.apiKey) return deny("The bot needs an OpenAI key.");
  if (busy) return deny("One clip is processing. Try again shortly.");
  const file = i.options.getAttachment("file");
  if (file && file.size > 500 * 1024 * 1024)
    return deny("Please use a file under 500 MiB.");
  const source = {
    file: file?.url,
    link: i.options.getString("link")?.trim(),
    drive: i.options.getString("drive")?.trim(),
  };
  try {
    resolveSource(source, cfg.hosts);
  } catch (e) {
    return deny(e instanceof UserError ? e.message : "Invalid media source.");
  }
  busy = true;
  try {
    await i.deferReply({ ephemeral: true });
    let transcript: string;
    try {
      transcript = await transcribe(source, cfg, review);
    } catch (e) {
      await i.editReply(
        e instanceof UserError
          ? e.message
          : "Audio processing failed or timed out. Retry with a shorter clip.",
      );
      return;
    }
    let files;
    try {
      const copy = await draft(
        transcript,
        i.options.getString("notes") ?? "",
        cfg.apiKey,
      );
      files = kit(copy, transcript);
      if (review) {
        try {
          await studio.add(copy, transcript, review);
        } catch {
          await i.editReply({
            content:
              "Saved the local kit but shared review failed. Check the dashboard before retrying.",
            files,
          });
          return;
        }
      }
    } catch {
      await i.editReply({
        content: "Drafting failed. Your transcript is attached.",
        files: [
          { name: "Transcript.txt", attachment: Buffer.from(transcript) },
        ],
      });
      return;
    }
    await i.editReply({
      content: review
        ? "Shared with the Veri + Rex dashboard. Open /scuffcast dashboard:true to edit."
        : "⟡ ScuffCast • Only you can see this reply. Rex gets YouTube + TikTok. Send Veri the remaining drafts. The HTML contains everything. Nothing was posted.",
      files,
    });
  } finally {
    busy = false;
  }
}
