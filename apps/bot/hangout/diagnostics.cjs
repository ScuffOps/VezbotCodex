"use strict";
const { setTimeout: sleep } = require("node:timers/promises");

// Closed vocabulary only. Never retain exception objects, URLs, headers,
// bodies, identifiers, arbitrary event types or socket close reasons.
const conversationModel = process.env.HANGOUT_MODEL || "gpt-4.1-mini";

async function forbiddenReason(response) {
  const data = await response.json().catch(() => null);
  const code = data?.error?.code;
  if (code === "unsupported_country_region_territory") return "region";
  if (code === "model_not_found" || code === "model_access_denied") return "model access";
  if (code === "insufficient_permissions") return "permissions";
  if (code === "ip_not_authorized") return "IP access";
  return "unspecified";
}
const stages = ["conversation", "transcription", "Eren voice", "playback", "side chat"];
const reasons = new Set([
  "failed", "timeout", "transport", "invalid stream", "stream error",
  "socket", "receive", "queue full", "session timeout", "commit timeout", "invalid event",
  "authentication", "quota", "throttled", "provider", "input", "closed",
]);
const events = new Map([
  ["auth_error", "authentication"],
  ["quota_exceeded", "quota"],
  ["rate_limited", "throttled"],
  ["commit_throttled", "throttled"],
  ["queue_overflow", "throttled"],
  ["input_error", "input"],
  ["insufficient_audio_activity", "input"],
  ["transcriber_error", "provider"],
  ["error", "provider"],
]);
function eventReason(type) {
  return events.get(type);
}
function describe(reason, code) {
  if (code === 403 && ["region", "model access", "permissions", "IP access", "unspecified"].includes(reason))
    return "HTTP 403 (" + reason + ")";
  if (reason === "http" && Number.isInteger(code) && code >= 300 && code <= 599)
    return "HTTP " + code;
  if (reason === "closed" && Number.isInteger(code) && code >= 1000 && code <= 4999)
    return "WS " + code;
  return reasons.has(reason) ? reason : "failed";
}
class Diagnostics {
  #last = new Map();
  record(stage, reason, code) {
    if (stages.includes(stage)) this.#last.set(stage, describe(reason, code));
  }
  summary() {
    return stages.map(s => s + " • " + (this.#last.get(s) || "none")).join("\n");
  }
  clear() { this.#last.clear(); }
}

// Only retry an explicit upstream gateway/unavailability response once.
// No retries of ambiguous transport errors, partial streams or voice data.
async function conversationRequest(options) {
  const url = "https://api.openai.com/v1/chat/completions";
  const first = await fetch(url, options);
  if (![502, 503, 504].includes(first.status)) return first;
  await first.body?.cancel().catch(() => {});
  await sleep(250, undefined, { signal: options.signal });
  return fetch(url, options);
}
module.exports = { conversationModel, forbiddenReason, Diagnostics, eventReason, conversationRequest };
