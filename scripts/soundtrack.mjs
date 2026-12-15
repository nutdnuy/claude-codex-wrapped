// Cuts the song to the scenes in plan.json. Needs ffmpeg. The song itself is never part of this repository.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const SR = 48000;
const run = (args, input) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 30 }); if (r.error) throw Error(r.error.code === 'ENOENT' ? 'ffmpeg is not installed.' : r.error.message); if (r.status) throw Error(`ffmpeg: ${r.stderr}`); return r.stdout; };

export function findSong(given, song, out) {
  if (given) { if (!fs.existsSync(given)) throw Error(`No such song file: ${given}`); return path.resolve(given); }
  for (const dir of [out, path.join(os.homedir(), 'Downloads'), path.join(os.homedir(), 'Music')]) {
    let list = []; try { list = fs.readdirSync(dir); } catch {}
    const f = list.find(f => f.includes(song.file) && /\.(mp3|m4a|wav|flac)$/i.test(f)); if (f) return path.join(dir, f);
  }
  return null;
}

export const frameAt = (plan, bars) => Math.round(bars * 240 / plan.song.bpm * 30);
export const timeline = plan => { let b = 0; const at = {}; for (const [id, n] of plan.scenes) { at[id] = b; b += n; } const tail = Math.round(plan.tailSeconds * 30); return { at, bars: b, frames: frameAt(plan, b) + tail, answer: frameAt(plan, at.quiz + plan.quizAnswerBar) }; };

export function makeSoundtrack(file, plan, out, log) {
  const { song } = plan, bar = 240 / song.bpm, t = timeline(plan);
  if (song.cuts.reduce((a, [x, y]) => a + y - x, 0) !== t.bars) throw Error(`plan.json: the cuts must add up to ${t.bars} bars, the length of the scenes.`);
  const raw = run(['-i', file, '-ar', String(SR), '-ac', '2', '-f', 'f32le', '-']);
  const x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), len = x.length / 2 / SR;
  if (Math.abs(len - song.seconds) > 1.5) throw Error(`${path.basename(file)} is ${len.toFixed(1)} s, but plan.json is cut for a ${song.seconds} s song. Use that song, or write a plan for yours.`);
  log(`Cutting ${path.basename(file)} to ${t.bars} bars at ${song.bpm} BPM`);
  const N = Math.round(t.frames / 30 * SR), mix = new Float32Array(N * 2), fade = Math.round(.03 * SR); let at = 0;
  song.cuts.forEach(([a, b], k) => {
    const d = Math.round(at * bar * SR), s = Math.round((song.firstBeat + a * bar) * SR), n = k === song.cuts.length - 1 ? N - d : Math.round((b - a) * bar * SR) + 1;
    if (d) for (let i = 0; i < fade; i++) { const w = .5 - .5 * Math.cos(Math.PI * i / fade); for (const c of [0, 1]) { const j = (d - fade + i) * 2 + c; mix[j] = mix[j] * (1 - w) + (x[(s - fade + i) * 2 + c] || 0) * w; } }
    for (let i = 0; i < n && d + i < N; i++) for (const c of [0, 1]) mix[(d + i) * 2 + c] = x[(s + i) * 2 + c] || 0;
    at += b - a;
  });
  for (let i = 0; i < 240; i++) for (const c of [0, 1]) mix[i * 2 + c] *= i / 240;
  for (let i = 0, e = SR / 2; i < e; i++) for (const c of [0, 1]) mix[(N - e + i) * 2 + c] *= 1 - i / e;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-sound-')), film = path.join(dir, 'film.wav'), web = path.join(dir, 'web.m4a');
  const save = (to, ...codec) => run(['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', '-', '-af', `volume=${song.gainDb}dB,alimiter=limit=0.80:attack=3:release=60:level=false:latency=true`, ...codec, to], Buffer.from(mix.buffer));
  save(web, '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart');
  // The film answers the quiz by itself: a short click, then a chime.
  const q = t.answer / 30, put = (t0, dur, f) => { for (let i = 0, s = Math.round(t0 * SR); i < dur * SR && s + i < N; i++) { const v = f(i / SR); mix[(s + i) * 2] += v; mix[(s + i) * 2 + 1] += v; } };
  put(q - .02, .03, s => .4 * Math.sin(2 * Math.PI * 2400 * s) * Math.exp(-s * 220));
  [1318.5, 1975.5].forEach((f, k) => put(q + .1 + k * .09, 1, s => .2 * Math.sin(2 * Math.PI * f * s) * Math.exp(-s * 5) * Math.min(1, s * 400)));
  save(film, '-c:a', 'pcm_s24le');
  return { dir, film, web };
}
