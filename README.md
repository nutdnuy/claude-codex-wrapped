# Claude + Codex Wrapped

รวมหนึ่งปีที่ใช้ Claude กับ Codex (ในแอป ChatGPT) เป็น Wrapped เรื่องเดียว: วิดีโอแนวตั้ง 2 นาทีที่ตัดลงจังหวะเพลง หน้าเว็บแบบกดเล่น และการ์ดสรุปสำหรับแชร์

An agent skill that turns your local Claude Code and Codex history into one Wrapped: a 2-minute vertical video cut to the beat, a tap-through page, and a share card.

![All 16 scenes, made with demo data](docs/scenes.jpg)

ภาพด้านบนใช้ข้อมูลสมมติ · The picture uses made-up data.

## ติดตั้ง · Install

```bash
git clone https://github.com/nutdnuy/claude-codex-wrapped ~/.claude/skills/claude-codex-wrapped
```

สำหรับ Codex ให้ใช้ `~/.agents/skills/claude-codex-wrapped` แทน · For Codex, clone into `~/.agents/skills/claude-codex-wrapped`.

ต้องมี Node 22.13 ขึ้นไป, ffmpeg และ Chrome · Needs Node 22.13+, ffmpeg and Chrome. No npm install, no API key.

## ใช้งาน · Use

1. ดาวน์โหลดเพลง [Upbeat ของ lNPLUSMUSIC](https://pixabay.com/music/upbeat-upbeat-upbeat-music-649038/) ไว้ใน Downloads · Download the song to your Downloads folder.
2. บอก Claude Code หรือ Codex ว่า "ทำ Claude Codex Wrapped ให้หน่อย" · Ask your agent for "my Claude Codex Wrapped".

หรือรันเอง · Or run it yourself:

```bash
node ~/.claude/skills/claude-codex-wrapped/scripts/wrapped.mjs --video
```

ลองดูหน้าตาก่อนด้วยข้อมูลสมมติได้ด้วย `--demo` · Add `--demo` to preview with made-up data.

## ข้อมูลอยู่ในเครื่อง · Privacy

ประวัติแชตถูกอ่านในเครื่องเท่านั้นและไม่ถูกอัปโหลด ผลลัพธ์ไม่มีข้อความ prompt ชื่อโปรเจกต์ หรือชื่อแชต แต่อาจมีชื่อ connector ของ Codex หนึ่งตัว หน้าเว็บโหลดฟอนต์จาก Google Fonts

Your history is read on your computer and never uploaded. Prompts, project names and chat titles never appear in the output. One Codex connector name can appear. The page loads its fonts from Google Fonts.

## อ่านตัวเลขอย่างไร · Reading the numbers

- Codex ไม่ใช่ ChatGPT ทั้งหมด แชตบน chatgpt.com ไม่ถูกนับ · Codex only. Chats on chatgpt.com are not counted.
- นับเฉพาะประวัติที่ยังเหลือในเครื่อง · Only history still saved on the computer counts.
- ชั่วโมงแชตนับทุกแชตที่เปิดพร้อมกัน · Chat hours count side-by-side chats separately.

## เพลง · Music

ไม่มีไฟล์เพลงใน repo เพราะ [Pixabay Content License](https://pixabay.com/service/license-summary/) ไม่ให้แจกไฟล์เดี่ยว ๆ เพลงนี้ขึ้นทะเบียน Content ID จึงอาจโดนแจ้งลิขสิทธิ์เมื่อโพสต์

The song is not in this repository, because the Pixabay Content License does not allow passing the file on by itself. It is registered with Content ID, so a post may get a copyright notice.

## เครดิต · Credits

ดัดแปลงจาก [Claude Wrapped](https://github.com/nateherkai/claude-wrapped) ของ Nate Herk (MIT) ซึ่งเป็นที่มาของตัวอ่านประวัติ Claude และตัวเล่นหน้าเว็บ · Adapted from Claude Wrapped by Nate Herk (MIT), the source of the Claude history reader and the page player.

ไม่ได้เกี่ยวข้องกับ Anthropic, OpenAI หรือ Spotify · Unofficial. Not affiliated with Anthropic, OpenAI or Spotify.
