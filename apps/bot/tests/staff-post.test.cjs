const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("@vezbot/database");
const assistant = require("../dist/services/staff-assistant");
const command = require("../dist/commands/moderation/staff-post");

for (const mode of ["manual", "revise", "cancel", "expired", "revoked", "public", "outsider", "poll"]) {
  test("staff-post " + mode, async t => {
    let checks = 0;
    const sent = [];
    const member = { roles: { cache: new Set(mode === "outsider" ? [] : ["1573846876640382982"]) },
      permissions: { has: () => false } };
    const source = { type: 0, permissionsFor: who => ({ has: () => who === member || mode === "public" }) };
    const target = { type: 0, permissionsFor: () => ({ has: () => mode !== "revoked" || checks === 1 }),
      send: async payload => { sent.push(payload); return { url: "https://discord.com" }; } };
    const guild = { id: "1573846876325683381", roles: { everyone: {} },
      members: { fetch: async () => { checks++; return member; }, fetchMe: async () => ({}), me: {} },
      channels: { fetch: async id => id === "source" ? source : target } };
    prisma.guildConfig.findUnique = async () => null;
    const ai = t.mock.method(assistant, "askStaff", async (_, request, previous) => {
      if (mode === "poll") return { kind: "poll", question: "Game?", answers: ["A","B"], hours: 12 };
      if (previous) assert.equal(previous.body, "draft");
      return { kind: "post", title: "Test", body: request };
    });
    const options = mode === "manual" ? { title: "Test", message: "Manual" } : { request: "draft" };
    let previews = 0;
    await command.execute({
      guild, guildId: guild.id, channelId: "source", id: "123", user: { id: "author" },
      inCachedGuild: () => true, options: { getChannel: () => ({ id: "dest" }), getString: key => options[key] },
      deferReply: async () => {}, editReply: async payload => ({
        awaitMessageComponent: async opts => {
          previews++;
          assert.equal(opts.filter({ user: { id: "other" }, customId: "staff-post:publish" }), false);
          payload.components.forEach(c => c.toJSON());
          if (mode === "expired") throw Error("time");
          const action = mode === "cancel" ? "cancel" : mode === "revise" && previews === 1 ? "reply" : "publish";
          return { customId: "staff-post:" + action, id: "456", deferUpdate: async () => {},
            showModal: async modal => modal.toJSON(),
            awaitModalSubmit: async () => ({ deferUpdate: async () => {}, fields: { getTextInputValue: () => "revised" } }) };
        },
      }),
    });
    assert.equal(sent.length, ["manual","revise","poll"].includes(mode) ? 1 : 0);
    if (sent.length) {
      assert.equal(sent[0].enforceNonce, true);
      assert.deepEqual(sent[0].allowedMentions.parse, []);
    }
    if (mode === "revise") assert.match(JSON.stringify(sent[0].components), /revised/);
    if (mode === "poll") assert.equal(sent[0].poll.duration, 12);
    if (["public","outsider","manual"].includes(mode)) assert.equal(ai.mock.callCount(), 0);
  });
}
