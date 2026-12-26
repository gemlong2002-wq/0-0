// 給「聽歌寫詞助手」用的背景引擎：收 YouTube Music 播放中的聲音，邊播邊寫詞。全部在本機處理。
import { RATE, WIN, Resampler, rms, digest, fillGaps, keepOld, splitSegment, isJunk, pushLine, mapTime } from './lib.js?v=9';

const host = [...(location.ancestorOrigins || [])][0] || '';
const ok = host.startsWith('chrome-extension://');
const send = m => parent.postMessage({ lyric: 1, ...m }, host);

let worker = null, seq = 0, ready = null, idle = 0;
const waits = new Map();
function ask(msg, move) {
  if (!worker) {
    worker = new Worker('worker.js?v=9', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') return send({ type: 'model', got: data.got, total: data.total });
      const w = waits.get(data.id); waits.delete(data.id);
      data.type === 'error' ? w?.no(new Error(data.message)) : w?.ok(data);
    };
    worker.onerror = e => { e.preventDefault?.(); stop(new Error('辨識引擎載入失敗')); };
  }
  return new Promise((yes, no) => { const id = ++seq; waits.set(id, { ok: yes, no }); worker.postMessage({ ...msg, id }, move || []); });
}
function stop(err) { worker?.terminate(); worker = ready = null; waits.forEach(w => w.no(err || new Error('停止'))); waits.clear(); }
const load = () => ready ??= ask({ type: 'load', model: 'turbo' }).catch(e => { ready = null; throw e; });

let toTrad = null;
async function trad(t) {
  toTrad ??= import('https://cdn.jsdelivr.net/npm/opencc-js@1.0.5/dist/esm/cn2t.js').then(m => m.Converter({ from: 'cn', to: 'tw' })).catch(() => x => x);
  return (await toTrad)(t);
}

const jobs = new Map(), queue = [];
let busy = false;

function begin(id, redo, old) {
  // 重寫時錯開起點：同一種切法再聽一次，多半漏一樣的地方（公版歌實測錯開 7 秒：20.4%→15.5%、10.4%→10.0%）
  const j = { id, old: old || [], blocks: [], samples: 0, marks: [], pos: redo ? (((redo - 1) % 3) + 1) * 7 * RATE : 0, t: 0, ended: false, cancel: false, lang: null, lines: [], heard: [] };
  jobs.set(id, j); queue.push(j); next();
}
function audio(j, m) {
  if (!j || j.ended || j.cancel) return;
  const raw = atob(m.b64), pcm = new Int16Array(raw.length / 2), by = new Uint8Array(pcm.buffer);
  for (let i = 0; i < raw.length; i++) by[i] = raw.charCodeAt(i);
  const f = Float32Array.from(pcm, x => x / 32768);
  // t 是這一塊「結尾」對應的歌曲秒數
  j.marks.push({ a: j.samples / RATE, v: Math.max(0, m.t - f.length / m.rate) });
  if (j.rs?.from !== m.rate) j.rs = new Resampler(m.rate, b => { j.blocks.push(b); j.samples += b.length; });
  j.rs.push(f);
}
function cut(j, from, to) {
  const a = Math.round(from * RATE), z = Math.min(j.samples, Math.round(to * RATE)), out = new Float32Array(Math.max(0, z - a)), S = 1600;
  for (let k = Math.floor(a / S); k * S < z; k++) out.set(j.blocks[k].subarray(Math.max(0, a - k * S), Math.min(S, z - k * S)), Math.max(0, k * S - a));
  return out;
}
async function hear(j, from, to) {
  const win = cut(j, from, to);
  if (rms(win) < 0.002) return null;
  if (!j.lang) j.lang = (await ask({ type: 'detect', audio: win.slice() })).language || 'english';
  return (await ask({ type: 'run', audio: win, language: j.lang }, [win.buffer])).chunks;
}
async function add(j, segs) {
  for (const s of segs) {
    for (const p of splitSegment(s, /[\u3040-\u30ff\u3400-\u9fff]/.test(s.text))) {
      if (isJunk(p.text)) continue;
      const text = j.lang === 'chinese' ? await trad(p.text) : p.text;
      pushLine(j.lines, { t: Math.round(mapTime(j.marks, p.start) * 100) / 100, text });
    }
  }
  j.lines.sort((a, b) => a.t - b.t);
}
async function write(j) {
  await load();
  while (!j.cancel) {
    const have = j.samples - j.pos, n = Math.min(have, WIN * RATE);
    if (!j.ended && have < WIN * RATE) { await new Promise(r => setTimeout(r, 300)); continue; }
    if (have < RATE * 0.5) break;
    const at = j.pos / RATE, sec = n / RATE, chunks = await hear(j, at, at + sec);
    if (!chunks) { j.pos += n; continue; }
    const { segs, advance } = digest(chunks, sec, j.ended && n === have);
    const abs = segs.map(s => ({ ...s, start: at + s.start, end: at + s.end }));
    j.heard.push(...abs); await add(j, abs);
    j.pos += Math.max(RATE, Math.round(advance * RATE));
    if (!j.cancel) send({ type: 'lines', job: j.id, lines: j.lines });
  }
  if (j.cancel) return;
  if (j.heard.length) await add(j, await fillGaps(j.heard, j.samples / RATE, (a, b) => hear(j, a, b), () => !j.cancel));
  if (j.old.length && j.lines.length) j.lines = keepOld(j.lines, j.old);
  if (!j.cancel) send({ type: 'done', job: j.id, lines: j.lines, lang: j.lang });
}
async function next() {
  if (busy) return;
  const j = queue.shift();
  if (!j) { clearTimeout(idle); idle = setTimeout(() => { if (!busy && !queue.length) stop(); }, 180000); return; } // 閒置 3 分鐘就放掉記憶體
  busy = true; clearTimeout(idle);
  try { if (!j.cancel) await write(j); }
  catch (e) { send({ type: 'fail', job: j.id, message: String(e?.message || e).slice(0, 200) }); stop(); }
  jobs.delete(j.id); busy = false; next();
}

if (ok) {
  addEventListener('message', e => {
    const m = e.data;
    if (e.source !== parent || e.origin !== host || m?.lyric !== 1) return;
    const j = jobs.get(m.job);
    if (m.cmd === 'begin') begin(m.job, m.redo, m.old);
    if (m.cmd === 'audio') audio(j, m);
    if (m.cmd === 'end' && j) j.ended = true;
    if (m.cmd === 'drop' && j) { j.cancel = true; j.blocks = []; j.samples = 0; }
  });
  send({ type: 'ready' });
}
