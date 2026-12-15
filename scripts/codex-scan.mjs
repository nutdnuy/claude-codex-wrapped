// Reads the local Codex history (the ChatGPT desktop app's Codex, the IDE extension and the CLI)
// and returns the year's numbers. Opens everything read-only. Prompt text is never kept.
//
// Counts chats a person started. Automated reviews, subagents and `codex exec` runs are left out.
// Turns that a forked chat copied from its parent are counted once.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const GAP_MS = 10 * 60 * 1000; // same idle cap as the Claude scanner
const TOOLS = { commandExecution: 'Terminal', mcpToolCall: 'Connectors', imageView: 'Image views', imageGeneration: 'Image generations', webSearch: 'Web search', fileChange: 'File edits', collabAgentToolCall: 'Agent tools' };
const PEOPLE = new Set(['user', 'voice_chat', 'realtime_voice', null, undefined]);
const started = (source, threadSource) => ['vscode', 'cli'].includes(source) && PEOPLE.has(threadSource);
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const lower = s => s ? s[0].toLowerCase() + s.slice(1) : s;
const hash = v => crypto.createHash('sha1').update(JSON.stringify(v ?? null)).digest('hex');
export const modelName = id => id.split('-').reduce((out, p, i) => i === 0 && p === 'gpt' ? 'GPT' : i === 1 && out === 'GPT' ? `GPT-${p}` : `${out} ${p[0]?.toUpperCase() ?? ''}${p.slice(1)}`.trim(), '');

const newest = (dir, re) => fs.readdirSync(dir).map(f => [f, Number(re.exec(f)?.[1] ?? -1)]).filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1])[0]?.[0];

// Emits { thread, model, archived, turn, id, type, at, content, server, tool } in time order per chat.
async function* fromDatabase(home) {
  const state = newest(home, /^state_(\d+)\.sqlite$/), items = newest(home, /^thread_history_(\d+)\.sqlite$/);
  if (!state || !items) return;
  const { DatabaseSync } = await import('node:sqlite');
  const st = new DatabaseSync(path.join(home, state), { readOnly: true }), db = new DatabaseSync(path.join(home, items), { readOnly: true });
  const rows = db.prepare(`select turn_id, item_id, item_type, created_at_ms,
    case when item_type = 'userMessage' then item_json end as message,
    case when item_type = 'mcpToolCall' then json_extract(item_json, '$.server') end as server,
    case when item_type = 'mcpToolCall' then json_extract(item_json, '$.tool') end as tool
    from thread_items where thread_id = ? order by created_at_ms, rollout_ordinal`);
  const turns = db.prepare('select turn_id, started_at, completed_at from thread_turns where thread_id = ?');
  const q = st.prepare('select id, model, archived, source, thread_source from threads order by created_at, id');
  for (const t of q.all()) {
    if (!started(t.source, t.thread_source)) continue;
    const base = { thread: t.id, model: t.model, archived: !!t.archived };
    for (const r of rows.iterate(t.id)) yield { ...base, turn: r.turn_id, id: r.item_id, type: r.item_type, at: r.created_at_ms, content: r.message ? JSON.parse(r.message).content : null, server: r.server, tool: r.tool };
    for (const r of turns.iterate(t.id)) for (const s of [r.started_at, r.completed_at]) if (s) yield { ...base, turn: r.turn_id, type: 'clock', at: s * 1000 };
  }
  st.close(); db.close();
}

function* walk(dir) {
  let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) { const p = path.join(dir, e.name); if (e.isDirectory()) yield* walk(p); else if (/^rollout-.*\.jsonl(\.zst)?$/.test(e.name)) yield p; }
}

// Codex appends to compressed logs, so one file can hold many zstd frames. Node stops after the first.
function unzstd(buf) {
  const parts = [];
  while (buf.length) { const { buffer, engine } = zlib.zstdDecompressSync(buf, { info: true }); parts.push(buffer); if (!engine.bytesWritten) break; buf = buf.subarray(engine.bytesWritten); }
  return Buffer.concat(parts);
}
// Line by line from bytes: a long chat can be bigger than the longest string Node allows.
function* lines(buf) { for (let i = 0; i < buf.length;) { let j = buf.indexOf(10, i); if (j < 0) j = buf.length; yield buf.toString('utf8', i, j); i = j + 1; } }
const EXTENSIONS = { 'web.search': 'webSearch', 'image_gen.generation': 'imageGeneration' };

// For Codex versions without the history database: the raw session logs.
function* fromLogs(home, log) {
  const files = [...walk(path.join(home, 'sessions')).map(f => [f, false]), ...walk(path.join(home, 'archived_sessions')).map(f => [f, true])]
    .sort((a, b) => path.basename(a[0]).localeCompare(path.basename(b[0])));
  for (const [file, archived] of files) {
    let raw; try { raw = fs.readFileSync(file); if (file.endsWith('.zst')) raw = unzstd(raw); } catch (e) { log(`  skipped one unreadable session log (${e.code || e.message})`); continue; }
    let base = null, turn = null, modern = false, n = 0; const out = [];
    for (const line of lines(raw)) {
      let j; try { j = JSON.parse(line); } catch { continue; }
      const p = j.payload || {}, at = Date.parse(j.timestamp);
      if (j.type === 'session_meta' && !base) { if (!started(p.source, p.thread_source)) break; base = { thread: p.id, model: null, archived }; }
      if (!base) continue;
      if (j.type === 'turn_context') { turn = p.turn_id || turn; base.model = p.model || base.model; }
      if (j.type !== 'event_msg' && j.type !== 'response_item') continue;
      if (p.type === 'item_completed' && p.item) { modern = true; out.push({ turn: p.turn_id, id: p.item.id, type: EXTENSIONS[p.item.kind] || lower(p.item.type), at: p.completed_at_ms || at, content: p.item.content, server: p.item.server, tool: p.item.tool }); }
      else if (p.type === 'task_started' || p.type === 'task_complete') { turn = p.turn_id || turn; out.push({ turn, type: 'clock', at }); }
      else {
        const type = p.type === 'user_message' ? 'userMessage' : p.type === 'mcp_tool_call_end' ? 'mcpToolCall' : p.type === 'exec_command_end' ? 'commandExecution' : p.type === 'patch_apply_end' ? 'fileChange' : p.type === 'web_search_end' ? 'webSearch' : null;
        if (type) out.push({ old: true, turn: turn || base.thread, id: p.call_id || `${base.thread}/${n++}`, type, at, content: p.message, server: p.invocation?.server, tool: p.invocation?.tool });
      }
    }
    if (base) for (const e of out) if (!(modern && e.old)) yield { ...base, ...e };
  }
}

export async function scanCodex({ homes = [process.env.CODEX_HOME || path.join(os.homedir(), '.codex')], year, until = null, logsOnly = false, log = () => {} }) {
  const hours = Array(24).fill(0), weekdays = Array(7).fill(0), heat = {}, dayChats = {}, models = {}, tools = {}, connectors = {};
  const chats = new Map(), owner = new Map(), seen = new Set(), prompts = new Set();
  const inYear = d => d.getFullYear() === year && (!until || dayKey(d) <= until);
  for (const home of homes) {
    if (!fs.existsSync(home)) continue;
    const useDb = !logsOnly && newest(home, /^state_(\d+)\.sqlite$/) && newest(home, /^thread_history_(\d+)\.sqlite$/);
    log(`Codex: reading ${home} (${useDb ? 'history database' : 'session logs'})`);
    const late = [];
    const take = e => {
      const d = new Date(e.at); if (!Number.isFinite(e.at) || !inYear(d)) return;
      if (!owner.has(e.turn)) owner.set(e.turn, e.thread); if (owner.get(e.turn) !== e.thread) return;
      if (e.id) { const k = `${e.turn}/${e.id}`; if (seen.has(k)) return; seen.add(k); }
      let c = chats.get(e.thread);
      if (e.type === 'userMessage') {
        const print = `${e.at}/${hash(e.content)}`; if (prompts.has(print)) return; prompts.add(print);
        if (!c) { chats.set(e.thread, c = { times: [], prompts: 0, archived: e.archived, model: e.model }); }
        c.prompts++; c.archived ||= e.archived; c.model ||= e.model;
        const k = dayKey(d); heat[k] = (heat[k] || 0) + 1; hours[d.getHours()]++; weekdays[d.getDay()]++; (dayChats[k] ||= new Set()).add(e.thread);
      } else if (!c) { late.push(e); return; }
      c.times.push(e.at);
      if (e.type === 'mcpToolCall') { if (e.tool === 'update_running_summary') return; const s = e.server === 'codex_apps' ? String(e.tool).split('.')[0] : e.server; if (s) connectors[s] = (connectors[s] || 0) + 1; }
      const t = TOOLS[e.type]; if (t) tools[t] = (tools[t] || 0) + 1;
    };
    for await (const e of useDb ? fromDatabase(home) : fromLogs(home, log)) take(e);
    for (const e of late) if (e.type === 'clock' && chats.has(e.thread)) chats.get(e.thread).times.push(e.at); // turn started just before its first prompt
  }
  const wall = new Set(), dayWork = {}; let work = 0;
  for (const c of chats.values()) {
    c.times.sort((a, b) => a - b); if (c.model) models[c.model] = (models[c.model] || 0) + 1;
    for (let i = 1; i < c.times.length; i++) { const b = c.times[i], a = Math.max(c.times[i - 1], b - GAP_MS); work += b - a; const k = dayKey(new Date(b)); dayWork[k] = (dayWork[k] || 0) + b - a; for (let m = Math.floor(a / 60000); m < Math.ceil(b / 60000); m++) wall.add(m); }
  }
  const days = Object.keys(heat).sort(), known = Object.values(models).reduce((a, b) => a + b, 0), big = days.reduce((a, k) => !a || heat[k] > heat[a] ? k : a, null);
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  return {
    firstDay: days[0] || null, lastDay: days.at(-1) || null, prompts: Object.values(heat).reduce((a, b) => a + b, 0), sessions: chats.size,
    archived: [...chats.values()].filter(c => c.archived).length, activeDays: days.length, activeHours: Math.round(wall.size / 60), workHours: Math.round(work / 3.6e6),
    toolCalls: Object.values(tools).reduce((a, b) => a + b, 0), models: top(models).map(m => ({ name: modelName(m.name), share: m.count / known })),
    tools, connectors: top(connectors), hours, weekdays, heat, big: big && { date: big, prompts: heat[big], sessions: dayChats[big].size },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const a = process.argv.slice(2), val = k => { const i = a.indexOf(k); return i < 0 ? null : a[i + 1]; };
  const d = await scanCodex({ year: Number(val('--year')) || new Date().getFullYear(), until: val('--until'), logsOnly: a.includes('--logs'), log: console.error });
  console.log(JSON.stringify(d));
}
