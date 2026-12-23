import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { scuffcastConfig } from "@vezbot/config";
import { transcribe, UserError } from "./scuffcast.service";
import { draft } from "./scuffcast-copy.service";

let active = false;
export async function processClip(req: IncomingMessage) {
  const { workflowKey, apiKey } = scuffcastConfig();
  const provided = req.headers["x-scuffcast-key"];
  if (
    !apiKey ||
    !workflowKey ||
    workflowKey.length < 32 ||
    typeof provided !== "string" ||
    Buffer.byteLength(workflowKey) !== Buffer.byteLength(provided) ||
    !timingSafeEqual(Buffer.from(workflowKey), Buffer.from(provided))
  )
    return { status: 401, body: { error: "Unauthorized" } };
  if (active) return { status: 429, body: { error: "Busy" } };
  if (
    !/^(video\/mp4|application\/octet-stream)(;|$)/i.test(
      req.headers["content-type"] || "",
    )
  )
    return { status: 415, body: { error: "Send raw MP4" } };
  if (Number(req.headers["content-length"]) > 500 * 1024 * 1024)
    return { status: 413, body: { error: "Too large" } };
  active = true;
  try {
    const transcript = await transcribe(req, { hosts: [], apiKey });
    const copy = await draft(transcript, "", apiKey);
    return { status: 200, body: { copy, transcript } };
  } catch (e) {
    return {
      status: 422,
      body: {
        error: e instanceof UserError ? e.message : "Clip processing failed",
      },
    };
  } finally {
    active = false;
  }
}
