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
    const id = req.headers["x-drive-id"];
    const checksum = req.headers["x-drive-md5"];
    if (
      id &&
      (typeof id !== "string" ||
        !/^[\w-]{10,150}$/.test(id) ||
        typeof checksum !== "string" ||
        !/^[0-9a-f]{32}$/i.test(checksum))
    )
      return { status: 400, body: { error: "Invalid file metadata" } };
    const review = id ? {} : undefined;
    const transcript = await transcribe(req, { hosts: [], apiKey }, review);
    const copy = await draft(transcript, "", apiKey);
    if (id) {
      await require("../../scuffcast/studio.cjs").add(
        copy,
        transcript,
        review,
        id,
        checksum,
      );
      return { status: 200, body: { id, review: true } };
    }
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
