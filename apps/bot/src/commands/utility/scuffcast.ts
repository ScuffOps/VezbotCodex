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
    "Create private posting drafts. Sends audio and text to OpenAI. Never posts.",
  )
  .setDMPermission(false)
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
  if (!cfg.guild || i.guildId !== cfg.guild || !cfg.users.includes(i.user.id))
    return deny("ScuffCast is restricted to configured editors.");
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
      transcript = await transcribe(source, cfg);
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
      files = kit(
        await draft(transcript, i.options.getString("notes") ?? "", cfg.apiKey),
        transcript,
      );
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
      content:
        "⟡ ScuffCast • Only you can see this reply. Rex gets YouTube + TikTok. Send Veri the remaining drafts. The HTML contains everything. Nothing was posted.",
      files,
    });
  } finally {
    busy = false;
  }
}
