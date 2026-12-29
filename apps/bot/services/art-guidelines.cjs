"use strict";
const { createHash, timingSafeEqual } = require("node:crypto");

const GUILD = "1260811106222608455";
const CHANNELS = ["1299501795634053171", "1265483686724501617"];
const PATH = "/api/internal/art-guidelines";
const denied = { status: 404, body: { error: "Not found" } };

// Railway holds only a SHA-256 digest and an expiry (Unix seconds).
// No shared control API key, user credentials, or Discord tokens in the response.
function authorized(header, config, now) {
  const match = /^(\d{10}):([a-f0-9]{64})$/.exec(config || "");
  if (!match || !/^Bearer [a-f0-9]{64}$/.test(header || "")) return false;
  const remaining = Number(match[1]) - now;
  if (remaining <= 0 || remaining > 3600) return false;
  const digest = createHash("sha256").update(header.slice(7)).digest();
  return timingSafeEqual(digest, Buffer.from(match[2], "hex"));
}

function textParts(components, depth = 0) {
  if (depth > 6) return [];
  return (components || []).flatMap(c => [
    ...(c.type === 10 && c.content ? [c.content] : []),
    ...textParts(c.components, depth + 1),
  ]);
}

function project(message, channel) {
  if (message.channel_id !== channel || !/^\d{17,20}$/.test(message.id)) {
    throw new Error("Unexpected message scope");
  }
  const text = [
    message.content,
    ...(message.embeds || []).flatMap(e => [
      e.title, e.description, ...(e.fields || []).flatMap(f => [f.name, f.value]), e.footer?.text,
    ]),
    ...textParts(message.components),
  ].filter(Boolean).join("\n");
  return {
    source: "https://discord.com/channels/" + GUILD + "/" + channel + "/" + message.id,
    pinned: Boolean(message.pinned), edited: message.edited_timestamp || null,
    text, hasAttachments: Boolean(message.attachments?.length),
  };
}

async function readChannel(client, id) {
  try {
    const channel = client.guilds.cache.get(GUILD)?.channels.cache.get(id);
    // Text and announcement only. Never enumerate channels, follow threads or download files.
    if (!channel || channel.guildId !== GUILD || ![0, 5].includes(channel.type)) {
      return { id, error: "channel_unavailable" };
    }
    const items = [];
    let before;
    for (let page = 0; page < 5; page++) {
      const query = new URLSearchParams({ limit: "100" });
      if (before) query.set("before", before);
      const rows = await client.rest.get("/channels/" + id + "/messages", { query });
      for (const m of rows) items.push(project(m, id));
      if (rows.length < 100) return { id, items: items.reverse(), truncated: false };
      before = rows.at(-1).id;
    }
    return { id, items: items.reverse(), truncated: true };
  } catch (err) {
    return { id, error: err?.status === 403 ? "missing_access" : "read_failed" };
  }
}

let active = false;
async function readGuidelines(req, client, config = process.env.VEZ_ART_READ_GRANT) {
  if (req.url !== PATH || req.method !== "GET" ||
      !authorized(req.headers.authorization, config, Math.floor(Date.now() / 1000))) return denied;
  if (!client.isReady()) return { status: 503, body: { error: "not_ready" } };
  if (active) return { status: 429, body: { error: "busy" } };
  active = true;
  try {
    const channels = await Promise.all(CHANNELS.map(id => readChannel(client, id)));
    return { status: 200, body: { channels } };
  } finally {
    active = false;
  }
}
module.exports = { readGuidelines };
