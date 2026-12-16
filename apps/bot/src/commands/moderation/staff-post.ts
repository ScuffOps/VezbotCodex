import {
  ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ComponentType,
  ContainerBuilder, InteractionContextType, MessageFlags, PermissionFlagsBits,
  SlashCommandBuilder, TextDisplayBuilder, type ChatInputCommandInteraction, type Guild,
} from "discord.js";
import { prisma } from "@vezbot/database";

import { askStaff, type Suggestion } from "../../services/staff-assistant";

const foxFam = "1573846876325683381";
const moderatorRoles = [
  "1573846876640382982", // mods
  "1573846876640382984", // CLERIC
  "1573846876682195054", // High Cleric
];

export const data = new SlashCommandBuilder()
  .setName("staff-post")
  .setDescription("Ask VezzyBoii for help, draft a post or poll, or enter an exact title and message")
  .setContexts(InteractionContextType.Guild)
  .addStringOption(option => option.setName("request").setDescription("Ask OpenAI for help or describe a post or poll")
    .setMaxLength(1800))
  .addChannelOption(option => option.setName("destination").setDescription("Where to publish (defaults to this channel)")
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
  .addStringOption(option => option.setName("title").setDescription("Card heading")
    .setMaxLength(100))
  .addStringOption(option => option.setName("message").setDescription("Post text with Discord formatting")
    .setMaxLength(3000));

const noMentions = { parse: [] };
const staffCategory = "1573846879748497447";
const botLogs = "1578819622847783006";
const required = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];

async function authorize(guild: Guild, user: string, sourceId: string, destinationId: string) {
  const [member, bot, source, target, config] = await Promise.all([
    guild.members.fetch({ user, force: true }),
    guild.members.fetchMe({ force: true }),
    guild.channels.fetch(sourceId, { force: true }),
    guild.channels.fetch(destinationId, { force: true }),
    prisma.guildConfig.findUnique({ where: { guildId: guild.id },
      select: { adminRoleId: true, modRoleId: true } }),
  ]);
  const staff = [...moderatorRoles, config?.adminRoleId, config?.modRoleId]
    .some(id => id && id !== guild.id && member.roles.cache.has(id));
  if (!staff && !member.permissions.has(PermissionFlagsBits.ManageGuild)) return null;
  if (!source || !target) return null;
  const inThread = source.type === ChannelType.PublicThread;
  const parent = inThread && source.parentId
    ? await guild.channels.fetch(source.parentId, { force: true })
    : source;
  if (!parent || parent.permissionsFor(guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel) !== false) {
    return null;
  }
  const approved = parent.id === botLogs || parent.parentId === staffCategory;
  if (inThread) {
    if (!approved || source.archived || source.locked) return null;
    const threadAccess = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessagesInThreads];
    if (!parent.permissionsFor(member)?.has(threadAccess)) return null;
    if (target.id === source.id && target.type === ChannelType.PublicThread) {
      return parent.permissionsFor(bot)?.has(threadAccess) ? target : null;
    }
  } else {
    const regularText = source.type === ChannelType.GuildText;
    if (!regularText && !(approved && source.type === ChannelType.GuildAnnouncement)) return null;
    if (!source.permissionsFor(member).has(required)) return null;
  }
  if (target.type !== ChannelType.GuildText && target.type !== ChannelType.GuildAnnouncement) return null;
  if (!target.permissionsFor(member).has(required) || !target.permissionsFor(bot).has(required)) return null;
  return target;
}

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.inCachedGuild()) {
    await interaction.reply({ content: "Run this in a private server channel.", flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (interaction.guildId !== foxFam) {
    await interaction.editReply("This command is only available in FoxFam.");
    return;
  }
  const destination = interaction.options.getChannel("destination")?.id ?? interaction.channelId;
  const check = () => authorize(interaction.guild, interaction.user.id, interaction.channelId, destination);
  const title = interaction.options.getString("title")?.trim();
  const body = interaction.options.getString("message")?.trim();
  let request = interaction.options.getString("request")?.trim();
  if (request ? title || body : !title || !body || /[\r\n]/.test(title)) {
    await interaction.editReply("Enter a request, or provide both a single-line title and a message.");
    return;
  }
  const label = (text: string) => new TextDisplayBuilder().setContent(text);
  const finish = (text: string) => interaction.editReply({
    flags: MessageFlags.IsComponentsV2, components: [label(text)], allowedMentions: noMentions,
  });
  const expires = Date.now() + 300000;
  const remaining = () => Math.max(1, expires - Date.now());
  let draft: Suggestion | undefined = title && body ? { kind: "post", title, body } : undefined;
  let context = "";
  while (Date.now() < expires) {
    const channel = await check();
    if (!channel) {
      await finish("Use a private staff channel. You and VezzyBoii both need posting access in the destination.");
      return;
    }
    if (request) {
      try {
        draft = await askStaff(interaction.user.id, request, draft, context);
        context = (context + "\n" + request).slice(-3600);
      } catch {
        await finish("I couldn’t prepare a reply. Try again in a minute or use title and message for a manual post.");
        return;
      }
    }
    if (!draft) return;
    const copy = draft.kind === "post" ? "## " + draft.title + "\n" + draft.body :
      draft.kind === "poll" ? "## " + draft.question + "\n" + draft.answers.map(a => "• " + a).join("\n") +
        "\nSingle choice · " + draft.hours + "h" : draft.body;
    const card = new ContainerBuilder().setAccentColor(0x536393).addTextDisplayComponents(label(copy));
    const buttons = new ActionRowBuilder<ButtonBuilder>();
    if (draft.kind !== "answer") {
      buttons.addComponents(new ButtonBuilder().setCustomId("staff-post:publish")
        .setLabel(draft.kind === "poll" ? "Publish poll" : "Publish").setStyle(ButtonStyle.Primary));
    }
    buttons.addComponents(
      new ButtonBuilder().setCustomId("staff-post:reply").setLabel("Ask / revise with AI").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId("staff-post:cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
    );
    const preview = await interaction.editReply({
      flags: MessageFlags.IsComponentsV2, allowedMentions: noMentions,
      components: [label("Private · destination <#" + destination + "> · expires <t:" +
        Math.floor(expires / 1000) + ":R> · mentions muted"), card, buttons],
    });
    const click = await preview.awaitMessageComponent({
      componentType: ComponentType.Button, time: remaining(),
      filter: button => button.user.id === interaction.user.id && button.customId.startsWith("staff-post:"),
    }).catch(() => null);
    if (!click) break;
    if (click.customId === "staff-post:reply") {
      const id = "staff-post:" + click.id;
      const input = new TextInputBuilder().setCustomId("request").setLabel("What should VezzyBoii do next?")
        .setStyle(TextInputStyle.Paragraph).setMaxLength(1800).setRequired(true);
      await click.showModal(new ModalBuilder().setTitle("Ask VezzyBoii via OpenAI").setCustomId(id)
        .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input)));
      const reply = await click.awaitModalSubmit({ time: remaining(),
        filter: modal => modal.user.id === interaction.user.id && modal.customId === id }).catch(() => null);
      if (!reply) break;
      await reply.deferUpdate();
      request = reply.fields.getTextInputValue("request").trim();
      await finish("Preparing your preview…");
      continue;
    }
    await click.deferUpdate();
    if (click.customId !== "staff-post:publish" || draft.kind === "answer") {
      await finish("Cancelled.");
      return;
    }
    const target = await check();
    if (!target || Date.now() >= expires) break;
    const options = { allowedMentions: noMentions, nonce: interaction.id, enforceNonce: true };
    if (draft.kind === "poll") {
      const member = await interaction.guild.members.fetch(interaction.user.id);
      if (![member, interaction.guild.members.me].every(person =>
        person && target.permissionsFor(person).has(PermissionFlagsBits.SendPolls))) {
        await finish("You and VezzyBoii both need Send Polls permission.");
        return;
      }
    }
    const sent = await target.send(draft.kind === "poll" ? {
      ...options, poll: { question: { text: draft.question }, answers: draft.answers.map(text => ({ text })),
        duration: draft.hours, allowMultiselect: false },
    } : { ...options, flags: MessageFlags.IsComponentsV2, components: [card] }).catch(() => null);
    await finish(sent ? "[View your published post](" + sent.url + ")" :
      "Couldn’t confirm delivery. Check the destination before retrying.");
    return;
  }
  await finish("Preview expired or access changed. Run /staff-post again.");
}
