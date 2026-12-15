#!/usr/bin/env node
// Claude + Codex Wrapped: one story from the local history of both apps. Everything stays on this computer.
//
//   node wrapped.mjs [--video] [--song <mp3>] [--no-music] [--year 2026] [--until 2026-12-12] [--name Alex]
//                    [--from <json of an earlier run>] [--codex-home <dir>]... [--chat <claude.ai export>] [--out <dir>] [--jobs 2] [--demo] [--no-open]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ASSETS = path.join(HERE, '..', 'assets');
const argv = process.argv.slice(2);
const all = k => argv.flatMap((a, i) => a === `--${k}` && argv[i + 1] && !argv[i + 1].startsWith('--') ? [argv[i + 1]] : []);
const arg = k => all(k).at(-1) ?? null, has = k => argv.includes(`--${k}`);
process.removeAllListeners('warning'); process.on('warning', w => { if (!/SQLite/.test(w.message)) console.error(w.message); });
const log = (...a) => console.error(...a), die = m => { log(m); process.exit(2); };
const YEAR = Number(arg('year')) || new Date().getFullYear(), DEMO = has('demo');
const OUT = path.resolve(arg('out') || path.join(os.homedir(), 'claude-codex-wrapped'));
const PLAN = JSON.parse(fs.readFileSync(arg('plan') || path.join(ASSETS, 'plan.json')));
const sum = a => a.reduce((x, y) => x + y, 0), keyMax = o => Object.keys(o).reduce((a, k) => a === null || o[k] > o[a] ? k : a, null);

function demo() {
  const wave = (n, f) => Array.from({ length: n }, (_, i) => Math.round(f(i)));
  const heat = (seed, scale, from) => { const h = {}; for (let i = from; i < 340; i++) { const r = Math.abs(Math.sin(i * seed)); if (r > .35) h[new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)] = Math.round(r * scale * (.4 + i / 340)); } return h; };
  const ch = heat(1.7, 40, 20), xh = heat(2.3, 34, 60), cp = sum(Object.values(ch)), xp = sum(Object.values(xh));
  const day = (total, peak) => { const w = wave(24, i => 100 * Math.exp(-(((i - peak + 36) % 24 - 12) ** 2) / 22) + 2), t = sum(w), out = w.map(v => Math.floor(v / t * total)); out[peak] += total - sum(out); return out; };
  const big = h => { const k = keyMax(h); return { date: k, prompts: h[k], sessions: 12 }; };
  return [{
    name: 'Alex', coverage: { firstDay: Object.keys(ch)[0], lastDay: Object.keys(ch).at(-1) }, heat: ch, clock: { hours: day(cp, 15) }, weekdays: wave(7, i => cp / 7 + i * 9), biggestDay: big(ch),
    totals: { prompts: cp, sessions: 610, activeHours: 412, claudeHours: 655, activeDays: Object.keys(ch).length, toolCalls: 88000, subagents: 520, commits: 310, linesWritten: 240000, webSearches: 1400, filesTouched: 3100 },
    models: [{ name: 'Opus 5.5', share: .61 }, { name: 'Sonnet 5.5', share: .24 }, { name: 'Haiku 5.5', share: .09 }], tools: [{ name: 'Bash', count: 31000 }, { name: 'Edit', count: 16000 }, { name: 'Write', count: 5200 }, { name: 'MCP', count: 4100 }],
  }, {
    firstDay: Object.keys(xh)[0], lastDay: Object.keys(xh).at(-1), prompts: xp, sessions: 480, activeDays: Object.keys(xh).length, activeHours: 350, workHours: 505, toolCalls: 61000,
    models: [{ name: 'GPT-6 Astra', share: .47 }, { name: 'GPT-5.5', share: .33 }, { name: 'GPT-6.2 Sol', share: .12 }], tools: { Terminal: 27000, 'File edits': 14500, Connectors: 3300, 'Web search': 900, 'Image generations': 240 },
    connectors: [{ name: 'github', count: 900 }], hours: day(xp, 20), weekdays: wave(7, i => xp / 7 + (6 - i) * 7), heat: xh, big: big(xh),
  }];
}

function scanClaude() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-'));
  try {
    const extra = ['name', 'chat'].flatMap(k => arg(k) ? [`--${k}`, arg(k)] : []);
    const r = spawnSync(process.execPath, [path.join(HERE, 'claude-scan', 'wrapped.mjs'), '--year', String(YEAR), '--out', dir, ...extra], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
    if (r.status !== 0) die('Could not read any Claude history, so there is nothing to combine.');
    return JSON.parse(fs.readFileSync(r.stdout.trim()));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const INTERNAL = /^(codex_app|chatgpt_space|cua_repl|node_repl|openai.*)$|^[0-9a-f]{8}-/i;
const pretty = s => ({ github: 'GitHub', gitlab: 'GitLab', youtube: 'YouTube', hubspot: 'HubSpot' })[s.toLowerCase()] || s.split(/[_-]/).map(w => (w[0]?.toUpperCase() || '') + w.slice(1)).join(' ');
const pct = x => `${Math.round(x * 100)}%`;

function merge(c, x) {
  const T = c.totals, tc = Object.fromEntries(c.tools.map(t => [t.name, t.count])), month = {};
  for (const [app, heat] of [['claude', c.heat], ['codex', x.heat]]) for (const [k, v] of Object.entries(heat)) (month[k.slice(0, 7)] ||= { claude: 0, codex: 0 })[app] += v;
  const months = Object.keys(month).sort().map(m => ({ m, ...month[m] }));
  const days = [...new Set([...Object.keys(c.heat), ...Object.keys(x.heat)])].sort().slice(-12).map(m => ({ m, claude: c.heat[m] || 0, codex: x.heat[m] || 0 }));
  const hours = c.clock.hours.map((v, h) => ({ claude: v, codex: x.hours[h] })), byHour = hours.map(h => h.claude + h.codex);
  const tools = [['Terminal', tc.Bash || 0, x.tools.Terminal], ['Connectors', tc.MCP || 0, x.tools.Connectors],
    ['File edits', sum(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].map(k => tc[k] || 0)), x.tools['File edits']], ['Web search', T.webSearches || 0, x.tools['Web search']]].map(([name, a, b]) => ({ name, claude: a, codex: b || 0 }));
  const total = { prompts: T.prompts + x.prompts, sessions: T.sessions + x.sessions, workHours: T.claudeHours + x.workHours, toolCalls: T.toolCalls + x.toolCalls };
  const named = x.connectors.find(k => !INTERNAL.test(k.name)), computer = x.connectors.find(k => k.name === 'cua_repl')?.count;
  // Small counts look odd next to big ones, so they are used only when nothing else is left.
  const keep = list => [...list.filter(t => t[0] >= 10), ...list.filter(t => t[0] > 0 && t[0] < 10)];
  const claude = { prompts: T.prompts, sessions: T.sessions, activeHours: T.activeHours, workHours: T.claudeHours, activeDays: T.activeDays, models: c.models.slice(0, 3).map(m => ({ name: m.name, share: m.share })), big: { date: c.biggestDay.date, prompts: c.biggestDay.prompts, sessions: c.biggestDay.sessions },
    tiles: keep([[T.linesWritten, 'lines written'], [T.subagents, 'subagents put to work'], [T.commits, 'commits'], [T.webSearches, 'web searches'], [T.filesTouched, 'files touched']]).slice(0, 3) };
  const codex = { prompts: x.prompts, sessions: x.sessions, activeHours: x.activeHours, workHours: x.workHours, activeDays: x.activeDays, models: x.models.slice(0, 3), big: x.big,
    tiles: keep([[x.tools['Image generations'], 'image generations'], [computer, 'computer actions'], [named?.count, `${named ? pretty(named.name) : ''} calls`], [x.tools['File edits'], 'file edits'], [x.tools['Web search'], 'web searches'], [x.tools.Terminal, 'terminal commands']]).slice(0, 3) };
  const lead = x.prompts >= T.prompts ? [codex, c.heat] : [claude, x.heat];
  const conn = tools[1].claude + tools[1].codex, night = sum(byHour.filter((_, h) => h >= 21 || h < 4)), second = Math.min(T.prompts, x.prompts);
  const title = conn / Math.max(1, total.toolCalls) >= .15 ? { name: 'The Toolsmith', line: 'You put your tools to work together.', value: conn, unit: `connector calls, ${pct(conn / total.toolCalls)} of all tool calls.` }
    : night / total.prompts >= .3 ? { name: 'The Nightshift', line: 'Your day starts when others stop.', value: night, unit: `prompts after 21:00, ${pct(night / total.prompts)} of the year.` }
    : total.workHours / total.sessions >= 1.5 ? { name: 'The Marathoner', line: 'You stay until the work is done.', value: total.workHours, unit: `chat hours across ${total.sessions.toLocaleString('en-US')} chats.` }
    : second / total.prompts >= .4 ? { name: 'The Switcher', line: 'You gave both apps real work.', value: second, unit: 'prompts in your second app alone.' }
    : { name: 'The Regular', line: 'You kept showing up.', value: Math.max(T.activeDays, x.activeDays), unit: 'active days in your main app.' };
  return { year: YEAR, name: arg('name') || c.name, firstDay: [c.coverage.firstDay, x.firstDay].sort()[0], lastDay: [c.coverage.lastDay, x.lastDay].sort().at(-1), claude, codex, sum: total, months, days,
    // The Claude scanner fills active days that have no saved prompt with an estimate.
    estimated: Math.max(0, sum(Object.values(c.heat)) - T.prompts), hours, peak: byHour.indexOf(Math.max(...byHour)), weekdays: c.weekdays.map((v, i) => v + x.weekdays[i]), tools, otherOnLeadDay: lead[1][lead[0].big.date] || 0, title };
}

const homes = all('codex-home').map(p => path.resolve(p));
let c, x, D;
if (arg('from')) { try { D = JSON.parse(fs.readFileSync(arg('from'))); } catch (e) { die(`Could not read ${arg('from')}: ${e.message}`); } if (!D.sum || !D.title) die('--from needs the wrapped-<year>.json of an earlier run.'); if (arg('name')) D.name = arg('name'); }
else if (DEMO) [c, x] = demo();
else {
  const { scanCodex } = await import('./codex-scan.mjs').catch(e => die(`Could not load the Codex reader: ${e.message}`));
  c = scanClaude();
  try { x = await scanCodex({ year: YEAR, log, ...(homes.length ? { homes } : {}) }); }
  catch (e) { die(e.code === 'ERR_UNKNOWN_BUILTIN_MODULE' ? `Reading Codex history needs Node 22.13 or newer. This is ${process.version}.` : `Could not read the Codex history: ${e.message}`); }
  if (!x.prompts) die(`No Codex chats from ${YEAR} were found. Use --codex-home <dir> if your Codex data lives elsewhere.`);
  if (!c.totals.prompts) die(`No Claude prompts from ${YEAR} were found on this computer.`);
}
D ||= merge(c, x);
fs.mkdirSync(OUT, { recursive: true });
const base = path.join(OUT, `wrapped-${D.year}`), files = { json: `${base}.json`, page: `${base}.html` };
fs.writeFileSync(files.json, JSON.stringify(D, null, 2));

let track = '', mix = null;
if (!has('no-music')) {
  const { findSong, makeSoundtrack } = await import('./soundtrack.mjs');
  const song = findSong(arg('song'), PLAN.song, OUT);
  if (song) { mix = makeSoundtrack(song, PLAN, OUT, log); process.on('exit', () => fs.rmSync(mix.dir, { recursive: true, force: true })); track = 'data:audio/mp4;base64,' + fs.readFileSync(mix.web).toString('base64'); }
  else { const m = `Song not found. Download "${PLAN.song.title}" by ${PLAN.song.artist} from ${PLAN.song.page} and run again (Downloads is searched), or pass --song <mp3>.`; if (has('video')) die(`${m}\nFor a silent video, add --no-music.`); log(`${m} The page was made without music.`); }
}
const inline = o => JSON.stringify(o).replace(/</g, '\\u003c');
fs.writeFileSync(files.page, fs.readFileSync(path.join(ASSETS, 'page.html'), 'utf8')
  .replace('/*__WRAPPED_DATA__*/null', () => inline(D)).replace('/*__PLAN__*/null', () => inline(PLAN)).replace('__TRACK__', () => track));

const { render } = await import('./film.mjs');
try { Object.assign(files, await render({ page: files.page, base, plan: PLAN, audio: mix?.film, video: has('video'), jobs: Math.max(1, Number(arg('jobs')) || Math.min(2, Math.ceil(os.cpus().length / 4))), log })); }
catch (e) { if (has('video')) die(`Video failed: ${e.message}`); log(`No preview images: ${e.message}`); }

const n = v => v.toLocaleString('en-US');
log(`\nClaude ${n(D.claude.prompts)} + Codex ${n(D.codex.prompts)} = ${n(D.sum.prompts)} prompts, ${n(D.sum.workHours)} chat hours, ${D.title.name}.`);
console.log(JSON.stringify(files, null, 2));
if (!has('no-open')) { const [cmd, a] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', files.page]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [files.page]]; spawn(cmd, a, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); }
