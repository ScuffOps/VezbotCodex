# ScuffCast • manual publishing

Use /scuffcast in the editor server with exactly one attachment (file), direct HTTPS download (link), or Google Drive file URL (drive). Add optional notes such as “Behind the Scuff EP01, VTuber tutorial, Mix It Up”. No social accounts are connected. The reply is visible only to the requester. Rex can publish YouTube and TikTok manually and pass Veri her text file or the complete editable HTML kit. Download HTML before opening it. Copy edits before closing. Files sent through Discord are handled by Discord.

## Bot setup after review

- Set SCUFFCAST_GUILD_ID and SCUFFCAST_USER_IDS (comma-separated numeric Discord user IDs for Veri and Rex). No default access. The command registers globally at startup but refuses every other guild and user.
- Use the bot service's OPENAI_API_KEY with access to gpt-4o-mini-transcribe and gpt-4.1-mini. Audio goes to OpenAI for transcription and transcript plus notes for drafting. Usage charges apply. No visual analysis, search volume data or social posting.
- Append ffmpeg to RAILPACK_DEPLOY_APT_PACKAGES on the bot service. Rebuild the bot. No migrations or dashboard changes are needed.
- Optional SCUFFCAST_MEDIA_HOSTS is a comma-separated list of exact, trusted public media domains you control. No URLs, wildcards, user-managed DNS, internal hosts or redirects. Keep outbound access to private networks blocked. Watch pages and folder links aren't direct media.
- For private Drive enable Drive API on a dedicated Google service account, store its JSON in the bot secret SCUFFCAST_DRIVE_JSON and grant its email Viewer on only the final exports folder. Keep downloads enabled. The bot requests drive.readonly. Without this credential only public files that Google serves directly without interstitials or redirects work.
- Test with a small spoken MP4 and an authorized account. Check the text and editable kit, then test a denied user, an approved direct URL, and a private Drive file. The tests use mock services. No production credentials are needed for tests.

## Limits

Up to 500 MiB and 12 minutes per job, one per bot process. Discord's attachment limit also applies. Use MP4, MOV, WebM, WAV or MP3. The first audio track is decoded to mono WAV. Temporary files are removed on job completion or handled failure. A failed draft returns the transcript when available. If links expire, request a fresh link. Always review names, claims and platform-specific length limits before copying.
