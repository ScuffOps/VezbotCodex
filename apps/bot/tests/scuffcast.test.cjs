const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveSource,
  transcribe,
} = require("../dist/services/scuffcast.service");
const {
  kit,
  validateCopy,
} = require("../dist/services/scuffcast-copy.service");
const hosts = ["video.example.org"];
const link = "https://video.example.org/test.mp4?signature=abc";
const drive = "https://drive.google.com/file/d/abcd1234567890/view?usp=sharing";
test("one trusted source only", () => {
  for (const src of [
    {},
    { drive, link },
    { link: "http://video.example.org/abc" },
    { link: "https://video.example.org.evil.test/" },
    { link: "https://127.0.0.1/" },
    { drive: "https://drive.google.com/drive/folders/abc" },
    { file: link },
  ])
    assert.throws(() => resolveSource(src, hosts));
  assert.equal(resolveSource({ link }, hosts).url.href, link);
  assert.equal(
    resolveSource(
      { file: "https://cdn.discordapp.com/attachments/1/2/video.mp4" },
      [],
    ).google,
    false,
  );
  assert.equal(resolveSource({ link: drive }, []).google, true);
  assert.match(
    resolveSource({ drive }, []).url.href,
    /files\/abcd1234567890\?alt=media/,
  );
});
test("no redirect following or API auth on direct downloads", async (t) => {
  t.mock.method(global, "fetch", async (url, opts) => {
    assert.equal(opts.redirect, "manual");
    assert.equal(opts.headers.Authorization, undefined);
    return new Response("redirect", {
      status: 302,
      headers: { location: "https://invalid.example" },
    });
  });
  await assert.rejects(
    transcribe({ link }, { hosts, apiKey: "test" }),
    /Download failed/,
  );
  assert.equal(fetch.mock.calls.length, 1);
});
test("Drive credentials are scoped to Google only and large files fail closed", async (t) => {
  const { privateKey } = require("node:crypto").generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const driveConfig = JSON.stringify({
    client_email: "test@example.org",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  });
  t.mock.method(global, "fetch", async (url, opts) => {
    if (String(url) === "https://oauth2.googleapis.com/token")
      return Response.json({ access_token: "drive-token" });
    assert.equal(url.hostname, "www.googleapis.com");
    assert.equal(opts.headers.Authorization, "Bearer drive-token");
    return new Response("media", {
      headers: { "content-type": "video/mp4", "content-length": "999999999" },
    });
  });
  await assert.rejects(
    transcribe({ drive }, { hosts, drive: driveConfig }),
    /500 MiB/,
  );
  assert.equal(fetch.mock.calls.length, 2);
});
test("malformed model output and hostile transcripts", () => {
  assert.throws(() => validateCopy({}));
  const injection = "</textarea><script>alert(1)</script>";
  const files = kit({ "X • Post": "copy me" }, injection);
  assert.ok(files[1].attachment.toString().includes(injection));
  assert.ok(!files[2].attachment.toString().includes(injection));
  assert.ok(files[2].attachment.toString().includes("&lt;/textarea&gt;"));
});
test("handoff separates editor platforms from Veri's drafts", () => {
  const files = kit({"YouTube • Tags":"tag","TikTok • Caption":"hook","X • Post":"post"},"voice");
  assert.match(files[0].attachment.toString(),/YouTube.*[\s\S]*TikTok/);
  assert.doesNotMatch(files[0].attachment.toString(),/X • Post/);
  assert.doesNotMatch(files[1].attachment.toString(),/YouTube|TikTok/);
  assert.match(files[1].attachment.toString(),/X • Post/);
});
