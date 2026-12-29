"use strict";
const { setTimeout: sleep } = require("node:timers/promises");

// Closed vocabulary only. Never retain exception objects, URLs, headers,
// bodies, identifiers, arbitrary event types or socket close reasons.
function modelOptions(model) {
  return { model, reasoning_effort: "low" };
}

async function limitFailure(response) {
  const data = await response.json().catch(() => null);
  const codes = [data?.error?.code, data?.error?.type];
  const code = ["insufficient_quota", "billing_hard_limit_reached", "rate_limit_exceeded"]
    .find(value => codes.includes(value));
  const quota = code === "insufficient_quota" || code === "billing_hard_limit_reached";
  const reason = code === "rate_limit_exceeded" ? "rate limit" : "unspecified";
  const delay = response.headers?.get("retry-after");
  const seconds = /^\d{1,6}(?:\.\d+)?$/.test(delay) ? Math.ceil(Number(delay)) : 0;
  const hint = seconds > 0 ? `, retry after ${seconds}s` : "";
  const error = quota ? "HTTP 429 (quota or billing limit)" : `HTTP 429 (${reason}${hint})`;
  return { error, code, retryAfterSeconds: seconds || undefined };
}

async function probe(model) {
  const start = performance.now();
  try {
    const response = await require("./meter.cjs").request("Join checks","https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: "Bearer " + process.env.OPENAI_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        ...modelOptions(model),
        store: false,
        max_completion_tokens: 1024,
        messages: [{ role: "user", content: "Reply with only: SAY The microphone is ready." }],
      }),
    });
    if(response.status===402)return {model,error:"Eren budget paused · see /hangout stats"};
    if (response.status === 429) return { model, status: 429, ...await limitFailure(response) };
    if (!response.ok) {
      const reason = response.status === 403 ? await forbiddenReason(response) : "http";
      return { model, status: response.status, error: describe(reason, response.status) };
    }
    const reply = (await response.json()).choices?.[0];
    if (reply?.finish_reason !== "stop" || !reply.message?.content?.trim()?.startsWith("SAY "))
      return { model, error: "invalid reply" };
    return { model, ms: Math.round(performance.now() - start) };
  } catch {
    return { model, error: "timeout or transport" };
  }
}

async function selectVoiceModel() {
  const candidates = process.env.HANGOUT_MODEL
    ? [process.env.HANGOUT_MODEL]
    : ["gpt-6.3-astra", "gpt-6-luna"];
  const tests = await Promise.all(candidates.map(probe));
  const passed = tests.filter(test => !test.error);
  if (!passed.length && !process.env.HANGOUT_MODEL) {
    const fallback = await probe("gpt-5.4-mini");
    tests.push(fallback);
    if (!fallback.error) passed.push(fallback);
  }
  // Only log fixed probe outcomes. Model overrides may contain private identifiers.
  const failures = tests.filter(test => test.error).map(({ model, status, error, code, retryAfterSeconds }) => ({
    model: process.env.HANGOUT_MODEL ? "configured override" : model,
    status, error, code, retryAfterSeconds,
  }));
  if (failures.length) {
    console.warn(JSON.stringify({
      message: "Hangout join model failure",
      level: "warn",
      joinTestPassed: passed.length > 0,
      failures,
    }));
  }
  // Prefer the flagship within a quarter second of the quickest successful reply.
  const fastest = Math.min(...passed.map(test => test.ms));
  const selected = passed.find(test => test.ms <= fastest + 250);
  const report = "Reasoning low / host deep dive medium • " + tests.map(t => t.model + " " + (t.error || t.ms + " ms")).join(" • ");
  return { model: selected?.model, report };
}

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
  if(code===402 && ["cap exhausted","insufficient headroom","meter unavailable"].includes(reason))
    return "Eren "+reason+" • /hangout stats";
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
  const first = await require("./meter.cjs").request("Voice",url, options);
  if (![502, 503, 504].includes(first.status)) return first;
  await first.body?.cancel().catch(() => {});
  await sleep(250, undefined, { signal: options.signal });
  return require("./meter.cjs").request("Voice",url, options);
}
module.exports = { modelOptions, selectVoiceModel, forbiddenReason, Diagnostics, eventReason, conversationRequest };
