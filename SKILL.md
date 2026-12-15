---
name: claude-codex-wrapped
description: Use when someone wants one Wrapped for both Claude and ChatGPT or Codex, such as "claude codex wrapped", "combine my Claude and ChatGPT Wrapped", "my year with both AIs", "ทำ Wrapped Claude กับ ChatGPT", "รวม Wrapped", or a Spotify Wrapped style video, page or share card of their AI usage across the two apps.
---

# Claude + Codex Wrapped

Builds one 16-scene story from the Claude Code and Codex history saved on this computer: a page with music, a share card, and a 2-minute 1080x1920 video cut to the beat. The history is read locally and never uploaded. The page loads two fonts from Google Fonts.

## Run it

1. Check the tools: Node 22.13 or newer, ffmpeg, and Chrome, Edge or Chromium. The script looks for the browser itself and says so if there is none.

   ```bash
   node --version && ffmpeg -version | head -1
   ```

2. Get the song. The scenes are cut to [Upbeat by lNPLUSMUSIC](https://pixabay.com/music/upbeat-upbeat-upbeat-music-649038/). Its licence does not allow the file to be passed on by itself, so each person downloads it once from that page. The script finds it in Downloads (the file name contains `649038`). If it is missing, give the user the link and wait, or offer `--no-music`.

3. Build the page and card first. This takes a few seconds, or a few minutes with a large history.

   ```bash
   node "<this skill folder>/scripts/wrapped.mjs" --no-open --name "<their name>"
   ```

   Leave out `--name` if they gave none. It prints the output paths as JSON. Files go to `~/claude-codex-wrapped/`.

4. Look at `wrapped-<year>-scenes.jpg`, which shows all 16 scenes as they end. Check for cut-off text, and compare the big numbers with `wrapped-<year>.json`. Tell the user about any warning the script printed.

5. Make the video from the numbers you just checked. `--from` matters: without it the history is scanned again, and this very session changes the totals.

   ```bash
   node "<this skill folder>/scripts/wrapped.mjs" --no-open --video --from ~/claude-codex-wrapped/wrapped-<year>.json
   ```

   It takes about 5 to 10 minutes, so run it in the background. At the end it checks the size and length, and prints the measured sound level. Around -14 LUFS with a peak below 0 is right. If the computer is short of memory, add `--jobs 1`.

6. Give the user the video, page and card, plus the notes under "Tell the user".

| Option | Use |
|---|---|
| `--video` | Also render the MP4 |
| `--name Alex` | Name on the cover. The default is the first word of the git name |
| `--from <json>` | Use the numbers of an earlier run, with no new scan |
| `--no-open` | Do not open the page in the browser when done |
| `--year 2026` | Another year |
| `--song <mp3>` | The song is somewhere else |
| `--no-music` | Silent page and video |
| `--codex-home <dir>` | Codex data folder. Repeat it to add an older copy; overlaps count once |
| `--chat <zip or folder>` | Add a claude.ai export to the Claude side |
| `--out <dir>` | Another output folder |
| `--jobs 1` | Render one scene at a time, for a computer short of memory. The default is 2 |
| `--demo` | Made-up data, to preview the design |

## Tell the user

- **Codex is not all of ChatGPT.** It covers chats started in Codex (desktop, IDE extension, CLI). Chats on chatgpt.com are not on this computer.
- **The dates covered.** Give `firstDay` and `lastDay` from the JSON. If they cover only weeks, say plainly that this is not the whole year. With fewer than three months, the monthly chart becomes the latest 12 active days.
- **Totals are what is still saved.** Claude Code deletes sessions after 30 days by default, so its side may be low. `"cleanupPeriodDays": 400` in `~/.claude/settings.json` keeps more for next time. Change it only if they ask.
- **Chat hours count every chat**, so two chats running side by side count twice. Clock hours are shown per app and not added, because the apps overlap.
- **The song is registered with Content ID.** A post may get a copyright notice on YouTube, Facebook or Instagram. Credit: "Upbeat by lNPLUSMUSIC, from Pixabay".
- **You cannot hear the video.** Say the sound was checked by measurement only, and ask them to listen before posting.
- **Privacy:** prompts, project names and chat titles never appear. The page and video can show the name of one Codex connector.
- **What to post:** the video or the card. The page has the soundtrack inside it, so it is best kept for personal use.
- **Language:** all scenes are in English.

## Another song

`assets/plan.json` holds the song and the scene lengths, both in bars. To use a different song, copy the file, change it, and pass `--plan <file> --song <mp3>`.

1. Measure the tempo and the time of the first downbeat. Check them against the kick drum at several places in the song; a wrong `firstBeat` puts every cut off the beat.
2. List the sections in bars (intro, chorus, quiet part, ending).
3. Set `cuts`, the bar ranges played back to back. Their total must equal the total of `scenes`.
4. Put a strong section on `prompts` and on `hours`, a quiet one on `quiz`, and the song's own ending on `summary`.
5. Run without `--video`, then check the joins in the soundtrack before rendering.

## Files

- `scripts/wrapped.mjs`: the command. Merges both apps, picks the title, writes the page.
- `scripts/codex-scan.mjs`: reads Codex history from its database, or from the session logs on versions without one.
- `scripts/claude-scan/`: the Claude reader from Claude Wrapped by Nate Herk.
- `scripts/soundtrack.mjs`, `scripts/film.mjs`: cut the song and render the frames.
- `assets/page.html`: the story page. `assets/plan.json`: song and timing.

## If it fails

| Message | Do this |
|---|---|
| `Song not found` | Give the user the song link, or use `--no-music` |
| `ffmpeg is not installed` | Ask them to install ffmpeg. Without it there is no music, card or video |
| `needs Node 22.13 or newer` | Ask them to update Node |
| `Chrome was not found` | Set `CHROME` to the path of a Chromium browser |
| `No Codex chats` or `No Claude prompts` | Only one app has history. For Claude alone, suggest [claude-wrapped](https://github.com/nateherkai/claude-wrapped) |
| `skipped one unreadable session log` | That chat is missing from the totals. Tell the user |
