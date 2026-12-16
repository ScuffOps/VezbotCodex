const test = require("node:test");
const assert = require("node:assert/strict");
const { prisma } = require("@vezbot/database");
const assistant = require("../dist/services/staff-assistant");
const command = require("../dist/commands/moderation/staff-post");

for (const mode of ["manual", "revise", "cancel", "expired", "revoked", "public", "outsider", "poll", "forum", "other-thread", "locked", "bot-logs", "cleric", "high-cleric"]) {
  test("staff-post " + mode, async t => {
    let checks = 0;
    const sent = [];
    const roles = { outsider: [], cleric: ["1573846876640382984"], "high-cleric": ["1573846876682195054"] };
    const member = { roles: { cache: new Set(roles[mode] ?? ["1573846876640382982"]) },
      permissions: { has: () => false } };
    const threaded = ["forum", "other-thread", "locked"].includes(mode);
    const parent = {
      type: 15, id: "parent", parentId: mode === "other-thread" ? "elsewhere" : "1573846879748497447",
      permissionsFor: who => ({ has: () => who !== guild.roles.everyone || mode === "public" }),
    };
    const source = {
      id: mode === "bot-logs" ? "1578819622847783006" : "source",
      type: threaded ? 11 : 0, parentId: threaded ? "parent" : null,
      locked: mode === "locked", permissionsFor: parent.permissionsFor,
      send: async payload => target.send(payload),
    };
    const target = { type: 0, permissionsFor: () => ({ has: () => mode !== "revoked" || checks === 1 }),
      send: async payload => { sent.push(payload); return { url: "https://discord.com" }; } };
    const guild = { id: "1573846876325683381", roles: { everyone: {} },
      members: { fetch: async () => { checks++; return member; }, fetchMe: async () => ({}), me: {} },
      channels: { fetch: async id => id === "parent" ? parent : id === source.id ? source : target } };
    prisma.guildConfig.findUnique = async () => null;
    const ai = t.mock.method(assistant, "askStaff", async (_, request, previous) => {
      if (mode === "poll") return { kind: "poll", question: "Game?", answers: ["A","B"], hours: 12 };
      if (previous) assert.equal(previous.body, "draft");
      return { kind: "post", title: "Test", body: request };
    });
    const options = mode === "manual" ? { title: "Test", message: "Manual" } : { request: "draft" };
    let previews = 0;
    await command.execute({
      guild, guildId: guild.id, channelId: source.id, id: "123", user: { id: "author" },
      inCachedGuild: () => true, options: { getChannel: () => threaded ? null : ({ id: "dest" }), getString: key => options[key] },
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
    assert.equal(sent.length, ["manual","revise","poll","forum","bot-logs","cleric","high-cleric"].includes(mode) ? 1 : 0);
    if (sent.length) {
      assert.equal(sent[0].enforceNonce, true);
      assert.deepEqual(sent[0].allowedMentions.parse, []);
    }
    if (mode === "revise") assert.match(JSON.stringify(sent[0].components), /revised/);
    if (mode === "poll") assert.equal(sent[0].poll.duration, 12);
    if (["public","outsider","manual"].includes(mode)) assert.equal(ai.mock.callCount(), 0);
  });
}
