CREATE TABLE "hangout_profiles" (
  "id" TEXT PRIMARY KEY,
  "guild_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "facts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "revision" INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX "hangout_profiles_guild_id_user_id_key"
  ON "hangout_profiles" ("guild_id", "user_id");
