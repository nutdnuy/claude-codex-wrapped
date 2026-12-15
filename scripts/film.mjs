// Renders the page with a headless Chrome: the share card, a contact sheet of every scene, and the film.
// The page's clock is driven frame by frame, so the film is exact however slow the computer is.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { frameAt, timeline } from './soundtrack.mjs';

function findChrome() {
  const home = os.homedir(), cache = [path.join(home, 'Library/Caches/ms-playwright'), path.join(home, '.cache/ms-playwright'), path.join(process.env.LOCALAPPDATA || home, 'ms-playwright')], found = [];
  for (const dir of cache) try { for (const d of fs.readdirSync(dir).filter(d => d.startsWith('chromium_headless_shell')).sort().reverse()) for (const s of fs.readdirSync(path.join(dir, d))) found.push(path.join(dir, d, s, process.platform === 'win32' ? 'chrome-headless-shell.exe' : 'chrome-headless-shell')); } catch {}
  const apps = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
  const hit = [process.env.CHROME, ...found, ...apps].find(p => p && fs.existsSync(p)); if (!hit) throw Error('Chrome was not found. Install it, or set CHROME to its path.'); return hit;
}

async function launch() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-chrome-'));
  // Chrome is driven over a pipe (file descriptors 3 and 4), so there is no network connection to lose.
  const proc = spawn(findChrome(), ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--renderer-process-limit=1', '--disable-extensions', '--hide-scrollbars', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const [, , , input, output] = proc.stdio, wait = new Map(), errors = []; let id = 0, dead = null, parts = [];
  const fail = m => { dead ||= Error(m); for (const w of wait.values()) { clearTimeout(w.timer); w.no(dead); } wait.clear(); };
  proc.on('error', e => fail(`Chrome did not start: ${e.message}`)); proc.on('exit', () => fail('Chrome closed unexpectedly.')); input.on('error', () => fail('Lost the connection to Chrome.')); output.on('close', () => fail('Lost the connection to Chrome.'));
  const receive = m => { if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); const w = wait.get(m.id); if (w) { wait.delete(m.id); clearTimeout(w.timer); m.error ? w.no(Error(m.error.message)) : w.ok(m.result); } };
  output.on('data', d => { let i; while ((i = d.indexOf(0)) >= 0) { receive(JSON.parse(Buffer.concat([...parts, d.subarray(0, i)]).toString())); parts = []; d = d.subarray(i + 1); } if (d.length) parts.push(d); });
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { if (dead) return no(dead); const n = ++id; wait.set(n, { ok, no, timer: setTimeout(() => { wait.delete(n); no(Error(`Chrome gave no answer to ${method} for 2 minutes.`)); }, 120000) }); input.write(JSON.stringify({ id: n, method, params, sessionId }) + '\0'); });
  return { send, errors, close: async () => { if (proc.exitCode === null && !proc.signalCode) { const gone = once(proc, 'exit'); proc.kill(); await gone.catch(() => {}); } fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } };
}

// Runs inside the page, before its own scripts.
function clock({ start, answer, last }) {
  let t = 0, frames = [], timers = [], uid = 0, prev = -1; const zero = new WeakMap();
  Object.defineProperty(performance, 'now', { value: () => t });
  window.requestAnimationFrame = f => (frames.push(f), ++uid);
  window.setTimeout = (f, d = 0) => { timers.push({ f, at: t + d }); return ++uid; };
  window.advance = async ({ from, to, skip }) => {
    for (let n = from; n <= to; n++) {
      t = n * 1000 / 30;
      const due = timers.filter(a => a.at <= t); timers = timers.filter(a => a.at > t); due.forEach(a => a.f());
      if (n === start) document.querySelector('#startBtn').click();
      if (n === answer) document.querySelector('.opt[data-right="true"]').click();
      const run = frames; frames = []; run.forEach(f => f(t));
      const i = +document.querySelector('.slide.active').dataset.i;
      if (i !== prev || due.length || n === answer || !skip || n === to || n % 6 === 0) {
        if (i === last && prev !== last) await new Promise(ok => { const img = document.querySelector('#cardImg'); if (img.naturalWidth) ok(); else img.addEventListener('load', ok, { once: true }); });
        for (const a of document.getAnimations()) { if (!zero.has(a)) { a.pause(); zero.set(a, t); } a.currentTime = t - zero.get(a); }
      }
      prev = i;
    }
    return prev;
  };
}

export async function render({ page, base, plan, audio, video, jobs, log }) {
  const t = timeline(plan), ids = plan.scenes.map(s => s[0]), cut = [...ids.map(i => frameAt(plan, t.at[i])), t.frames], last = ids.length - 1;
  if (spawnSync('ffmpeg', ['-version']).error) throw Error('ffmpeg is not installed.');
  let b = await launch(); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-film-'));
  try {
    const open = async b => {
      const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true }), S = (m, p) => b.send(m, p, sessionId);
      await S('Page.enable'); await S('Runtime.enable');
      await S('Emulation.setDeviceMetricsOverride', { width: 540, height: 960, deviceScaleFactor: 1, mobile: false });
      await S('Page.addScriptToEvaluateOnNewDocument', { source: `(${clock})(${JSON.stringify({ start: cut[1], answer: t.answer, last })})` });
      const ev = async s => { const r = await S('Runtime.evaluate', { expression: s, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
      await S('Page.navigate', { url: pathToFileURL(page).href + '?film=1&mute=1' });
      for (let i = 0; await ev('document.readyState !== "complete" || !window.advance || !document.querySelector(".slide.active")').catch(() => true); i++) { if (i > 300) throw Error(`The page did not load. ${b.errors[0] || ''}`); await new Promise(r => setTimeout(r, 100)); }
      const fonts = await ev(`Promise.all(['800 40px "Bricolage Grotesque"','500 40px "JetBrains Mono"'].map(f => document.fonts.load(f))).then(a => document.fonts.ready.then(() => a.every(x => x.length)))`);
      return { S, ev, fonts, go: (from, to = from, skip = false) => ev(`advance(${JSON.stringify({ from, to, skip })})`), 
        shot: async () => Buffer.from((await S('Page.captureScreenshot', { format: 'jpeg', quality: 98, clip: { x: 0, y: 0, width: 540, height: 960, scale: 2 }, optimizeForSpeed: true })).data, 'base64') };
    };

    const p = await open(b), files = {}; if (!p.fonts) log('Warning: the web fonts did not load (offline?), so fallback fonts were used.');
    let at = 0; const overflow = [];
    for (let i = 0; i <= last; i++) {
      const to = cut[i + 1] - 4, on = await p.go(at, to, true); at = to + 1; if (on !== i) throw Error(`Scene ${ids[i]} was expected, but the page shows scene ${on}.`);
      if (await p.ev(`(() => { const c = document.querySelector('.slide.active .content'); return c.scrollHeight - c.clientHeight > 4 })()`)) overflow.push(ids[i]);
      fs.writeFileSync(path.join(tmp, `s${String(i).padStart(2, '0')}.jpg`), await p.shot());
    }
    if (overflow.length) log(`Warning: text overflows in ${overflow.join(', ')}.`);
    files.card = `${base}-card.png`;
    fs.writeFileSync(files.card, Buffer.from(await p.ev(`fetch(document.querySelector('#cardImg').src).then(r => r.blob()).then(b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(b); }))`), 'base64'));
    const ff = a => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a]); if (r.status) throw Error(`ffmpeg: ${r.stderr}`); };
    files.preview = `${base}-scenes.jpg`; ff(['-framerate', '1', '-i', path.join(tmp, 's%02d.jpg'), '-vf', 'scale=300:-2,tile=8x2', '-frames:v', '1', files.preview]);
    if (b.errors.length) throw Error(`The page reported an error: ${b.errors[0]}`);
    if (!video) return files;

    await b.close(); b = null;

    // One Chrome per scene: a single one asked for screenshots of several pages at once can stop answering.
    const todo = ids.map((_, i) => i), started = Date.now(); let done = 0;
    const scene = async i => {
      const own = await launch(); let enc;
      try {
        const q = await open(own); await q.go(0, cut[i], true);
        enc = spawn('ffmpeg', ['-v', 'error', '-y', '-threads', '1', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:in_range=full:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2', '-crf', '14', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', path.join(tmp, `v${i}.mp4`)], { stdio: ['pipe', 'ignore', 'inherit'] });
        const end = once(enc, 'exit'); enc.stdin.on('error', () => {});
        for (let n = cut[i]; n < cut[i + 1]; n++) { if (n > cut[i]) { const on = await q.go(n); if (on !== i) throw Error(`Frame ${n} shows the wrong scene.`); } if (!enc.stdin.write(await q.shot())) await Promise.race([once(enc.stdin, 'drain'), end]); }
        enc.stdin.end(); if ((await end)[0] !== 0) throw Error('ffmpeg could not encode a scene.'); enc = null;
      } finally { enc?.kill(); await own.close(); }
    };
    const work = async () => {
      while (todo.length) {
        const i = todo.shift();
        for (let tries = 1; ; tries++) try { await scene(i); break; } catch (e) { if (tries === 3) { todo.length = 0; throw e; } log(`  scene "${ids[i]}" stopped (${e.message}) Starting it again.`); }
        log(`  scene ${++done}/${ids.length} (${Math.round((Date.now() - started) / 1000)} s)`);
      }
    };
    log(`Rendering ${(t.frames / 30).toFixed(1)} s of video`);
    const crews = await Promise.allSettled(Array.from({ length: jobs }, work)), bad = crews.find(r => r.status === 'rejected'); if (bad) throw bad.reason;
    const list = path.join(tmp, 'list.txt'); fs.writeFileSync(list, ids.map((_, i) => `file 'v${i}.mp4'\n`).join(''));
    files.video = `${base}.mp4`;
    ff(['-f', 'concat', '-safe', '0', '-i', list, ...(audio ? ['-i', audio, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '256k', '-metadata', `comment=Music: ${plan.song.title} by ${plan.song.artist}, ${plan.song.page}`] : []),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-bsf:v', 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1', '-movflags', '+faststart', files.video]);
    const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=nb_frames,width,height', '-of', 'csv=p=0', files.video], { encoding: 'utf8' }).stdout.trim();
    if (!probe.startsWith(`1080,1920,${t.frames}`)) throw Error(`The video came out wrong (${probe}, expected 1080,1920,${t.frames}).`);
    if (audio) { const m = spawnSync('ffmpeg', ['-hide_banner', '-i', files.video, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr; const last = re => [...m.matchAll(re)].at(-1)?.[1]; log(`Sound measured: ${last(/I:\s+(-?[\d.]+) LUFS/g)} LUFS, peak ${last(/Peak:\s+(-?[\d.]+) dBFS/g)} dBFS.`); }
    return files;
  } finally { await b?.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
}
