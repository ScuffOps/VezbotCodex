const { promisify } = require("node:util"),
  exec = promisify(require("node:child_process").execFile);
const { readFile } = require("node:fs/promises");
const safe = [
  "-protocol_whitelist",
  "file",
  "-format_whitelist",
  "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav",
];
const opts = { timeout: 90000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024 };
function captions(segments, vtt = false) {
  const stamp = (t) => {
    const s = new Date(Math.round(t * 1000)).toISOString().slice(11, 23);
    return vtt ? s : s.replace(".", ",");
  };
  return (
    (vtt ? "WEBVTT\n\n" : "") +
    segments
      .map(({ start, end, text }, i) =>
        [
          String(i + 1),
          stamp(start) + " --> " + stamp(end),
          text.trim().replace(/\s+/g, " "),
        ].join("\n"),
      )
      .join("\n\n") +
    "\n"
  );
}
async function inspect(input, dir) {
  const probe = JSON.parse(
    (
      await exec(
        "ffprobe",
        [
          "-v",
          "error",
          ...safe,
          "-show_streams",
          "-show_format",
          "-of",
          "json",
          input,
        ],
        opts,
      )
    ).stdout,
  );
  const v = probe.streams.find(
    (x) => x.codec_type === "video" && !x.disposition?.attached_pic,
  );
  const secs = Number(probe.format.duration);
  const warnings = [],
    frames = [];
  if (!v || !(secs > 0 && secs <= 721))
    return { warnings: ["No usable video track or duration"], frames };
  const turn =
    Math.abs(v.side_data_list?.find((d) => d.rotation)?.rotation || 0) % 180 ===
    90;
  const w = turn ? v.height : v.width,
    h = turn ? v.width : v.height;
  if (Math.abs(w / h - 9 / 16) > 0.03) warnings.push("Outside vertical 9:16");
  if (w < 1080 || h < 1920) warnings.push("Below 1080 × 1920 vertical");
  const args = ["-nostdin", "-threads", "1", ...safe, "-i", input];
  const report = (
    await exec(
      "ffmpeg",
      [
        ...args,
        "-t",
        "721",
        "-vf",
        "fps=3,scale=160:-2,blackdetect=d=1:pix_th=0.1",
        "-af",
        "silencedetect=n=-45dB:d=3,volumedetect",
        "-f",
        "null",
        "-",
      ],
      opts,
    )
  ).stderr;
  const peak = report.match(/max_volume: ([-.\d]+)/)?.[1];
  if (peak != null && Number(peak) >= -0.1)
    warnings.push("Audio peaks near 0 dB • check clipping");
  if (peak != null && Number(peak) < -24) warnings.push("Very quiet audio");
  for (const [re, label] of [
    [/black_start:([.\d]+)/g, "Black frames"],
    [/silence_start: ([.\d]+)/g, "Silence"],
  ]) {
    const hits = [...report.matchAll(re)]
      .slice(0, 5)
      .map((x) => Number(x[1]).toFixed(1) + "s");
    if (hits.length) warnings.push(label + " at " + hits.join(", "));
  }
  for (const part of [0.15, 0.45, 0.78]) {
    const at = +(part * secs).toFixed(2),
      file = dir + "/frame" + at + ".jpg";
    try {
      await exec(
        "ffmpeg",
        [
          "-ss",
          String(at),
          ...args,
          "-frames:v",
          "1",
          "-vf",
          "scale=720:1280:force_original_aspect_ratio=decrease",
          "-q:v",
          "3",
          file,
        ],
        opts,
      );
      frames.push({ at, jpg: (await readFile(file)).toString("base64") });
    } catch {
      warnings.push("Frame unavailable at " + at + "s");
    }
  }
  return { width: w, height: h, seconds: secs, peak, warnings, frames };
}
module.exports = { inspect, captions };
