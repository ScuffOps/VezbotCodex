import { sign } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";

export class UserError extends Error {}
export type Source = { file?: string; link?: string; drive?: string };
export type Settings = { hosts: string[]; drive?: string; apiKey?: string };
const limit = 500 * 1024 * 1024;
const exec = promisify(execFile);

export function resolveSource(source: Source, hosts: string[]) {
  const inputs = [source.file, source.link, source.drive].filter(Boolean);
  if (inputs.length !== 1)
    throw new UserError("Choose exactly one file, link, or Drive file.");
  let url: URL;
  try {
    url = new URL(inputs[0]!);
  } catch {
    throw new UserError("Paste a complete HTTPS file URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw new UserError(
      "Use a standard HTTPS file link without login credentials.",
    );
  if (source.file) {
    if (!["cdn.discordapp.com", "media.discordapp.net"].includes(url.hostname))
      throw new UserError("Attach the file directly in Discord.");
  } else if (source.drive || url.hostname === "drive.google.com") {
    const id =
      url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/|$)/)?.[1] ??
      (["/open", "/uc"].includes(url.pathname)
        ? url.searchParams.get("id")
        : null);
    if (
      url.hostname !== "drive.google.com" ||
      !id ||
      !/^[\w-]{10,150}$/.test(id)
    )
      throw new UserError("Use a Google Drive file link, not a folder.");
    return {
      url: new URL(
        "https://www.googleapis.com/drive/v3/files/" +
          id +
          "?alt=media&supportsAllDrives=true",
      ),
      google: true,
    };
  } else if (
    !hosts.includes(url.hostname) ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(url.hostname)
  ) {
    throw new UserError(
      "This host isn't approved. Use a trusted direct media URL, Drive file, or attachment.",
    );
  }
  return { url, google: false };
}

async function token(json?: string) {
  if (!json) return undefined;
  try {
    const { client_email, private_key } = JSON.parse(json);
    const iat = Math.floor(Date.now() / 1000);
    const endpoint = "https://oauth2.googleapis.com/token";
    const encode = (obj: object) =>
      Buffer.from(JSON.stringify(obj)).toString("base64url");
    const body =
      encode({ alg: "RS256", typ: "JWT" }) +
      "." +
      encode({
        iss: client_email,
        scope: "https://www.googleapis.com/auth/drive.readonly",
        aud: endpoint,
        iat,
        exp: iat + 600,
      });
    const assertion =
      body +
      "." +
      sign("RSA-SHA256", Buffer.from(body), private_key).toString("base64url");
    const r = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({
        assertion,
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      }),
    });
    const data = (await r.json()) as { access_token?: string };
    if (!r.ok || !data.access_token) throw Error();
    return data.access_token;
  } catch {
    throw new UserError(
      "Drive authorization failed. Check the bot service account.",
    );
  }
}

async function download(source: Source, cfg: Settings, path: string) {
  const { url, google } = resolveSource(source, cfg.hosts);
  const access = google ? await token(cfg.drive) : undefined;
  if (google && !access) {
    const id = url.pathname.split("/").pop()!;
    url.href =
      "https://drive.usercontent.google.com/download?export=download&confirm=t&id=" +
      id;
  }
  const signal = AbortSignal.timeout(150000);
  const failure = google
    ? "Drive could not download this file. Share it with the configured bot as Viewer, or attach it here."
    : "Download failed. Use an unexpired direct file link without redirects or attach the file.";
  try {
    const r = await fetch(url, {
      signal,
      redirect: "manual",
      headers: access ? { Authorization: "Bearer " + access } : {},
    });
    if (
      r.status !== 200 ||
      !r.body ||
      /text\/|html|json/i.test(r.headers.get("content-type") ?? "")
    ) {
      await r.body?.cancel();
      throw Error();
    }
    const stream = r.body;
    let bytes = 0;
    async function* checked() {
      const reader = stream.getReader();
      try {
        if (Number(r.headers.get("content-length")) > limit)
          throw new UserError("File exceeds 500 MiB.");
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > limit) throw new UserError("File exceeds 500 MiB.");
          yield value;
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
    }
    await pipeline(
      checked(),
      createWriteStream(path, { flags: "wx", mode: 0o600 }),
      { signal },
    );
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError(failure);
  }
}

export async function extract(input: string, output: string) {
  try {
    await exec(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav",
        "-i",
        input,
        "-map",
        "0:a:0",
        "-vn",
        "-t",
        "721",
        "-threads",
        "1",
        "-ar",
        "16000",
        "-ac",
        "1",
        "-c:a",
        "pcm_s16le",
        output,
      ],
      { timeout: 90000, killSignal: "SIGKILL" },
    );
    const wav = await readFile(output);
    if (wav.length > 720 * 32000 + 512)
      throw new UserError("Please split videos longer than 12 minutes.");
    if (wav.length < 3200) throw Error();
    return wav;
  } catch (e) {
    if (e instanceof UserError) throw e;
    if ((e as NodeJS.ErrnoException).code === "ENOENT")
      throw new UserError("Install FFmpeg on the bot service.");
    throw new UserError(
      "No readable audio. Try an MP4, MOV, WebM, MP3 or WAV with speech.",
    );
  }
}

export async function transcribe(
  source: Source | import("node:http").IncomingMessage,
  cfg: Settings,
  review?: Record<string, unknown>,
) {
  const dir = await mkdtemp(join(tmpdir(), "scuffcast-"));
  try {
    const input = join(dir, "source");
    if ("headers" in source) {
      let n = 0;
      async function* bounded(req: import("node:http").IncomingMessage) {
        for await (const chunk of req) {
          n += chunk.length;
          if (n > limit) throw new UserError("File exceeds 500 MiB.");
          yield chunk;
        }
      }
      await pipeline(
        bounded(source),
        createWriteStream(input, { flags: "wx", mode: 0o600 }),
        { signal: AbortSignal.timeout(150000) },
      );
    } else await download(source, cfg, input);
    const wav = await extract(input, join(dir, "audio.wav"));
    const form = new FormData();
    form.set("model", review ? "whisper-1" : "gpt-4o-mini-transcribe");
    if (review) {
      form.set("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "segment");
      review["qc"] = await require("../../scuffcast/media.cjs")
        .inspect(input, dir)
        .catch(() => ({ warnings: ["Video checks unavailable"], frames: [] }));
    }
    form.set(
      "file",
      new Blob([new Uint8Array(wav)], { type: "audio/wav" }),
      "speech.wav",
    );
    const r = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + cfg.apiKey },
      body: form,
      redirect: "error",
      signal: AbortSignal.timeout(180000),
    });
    if (!r.ok)
      throw new UserError(
        "Transcription failed. Check API access and billing.",
      );
    const result = (await r.json()) as {
      text?: string;
      segments?: { start: number; end: number; text: string }[];
    }; // segment-level captions
    if (review)
      review["segments"] = (result.segments ?? []).map(
        ({ start, end, text }) => ({ start, end, text }),
      );
    if (!result.text?.trim())
      throw new UserError("No speech detected. Try a clearer audio track.");
    return result.text.trim();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
