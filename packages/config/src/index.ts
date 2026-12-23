export { env } from "./env";
export type { Env } from "./env";

const list = (s?: string) =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

export function scuffcastConfig() {
  return {
    owner: process.env["HANGOUT_VERI_ID"],
    workflowKey: process.env["SCUFFCAST_WORKFLOW_KEY"],
    guild: process.env["SCUFFCAST_GUILD_ID"],
    users: list(process.env["SCUFFCAST_USER_IDS"]),
    hosts: list(process.env["SCUFFCAST_MEDIA_HOSTS"]).map((x) =>
      x.toLowerCase(),
    ),
    drive: process.env["SCUFFCAST_DRIVE_JSON"],
    apiKey: process.env["OPENAI_API_KEY"],
  };
}
