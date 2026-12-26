// 純邏輯，不碰畫面，方便測試
export const RATE = 16000;
export const WIN = 30; // Whisper 一次最多聽 30 秒

export function parseYouTube(s) {
  s = (s || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([\w-]{11})(?![\w-])/);
  return m ? m[1] : null;
}

export function fmt(t) {
  t = Math.max(0, t || 0);
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function lrcTime(t) {
  const cs = Math.max(0, Math.round((t || 0) * 100));
  const p = n => String(n).padStart(2, '0');
  return `[${p(Math.floor(cs / 6000))}:${p(Math.floor(cs / 100) % 60)}.${p(cs % 100)}]`;
}

export const toLrc = lines => lines.map(l => lrcTime(l.t) + l.text).join('\n');
export const toText = lines => lines.map(l => l.text).join('\n');

export function rms(a) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * a[i];
  return Math.sqrt(s / (a.length || 1));
}

// 模型遇到純音樂時常憑空冒出的字幕組用語，不是歌詞
const JUNK = /字幕(?:由|by|製作|制作|志愿|志願|組|组)|Amara|(?:請|请)不吝|(?:點|点)(?:贊|赞|讚).*(?:訂|订)|(?:謝謝|谢谢|感謝|感谢)(?:觀看|观看|收看|大家收看)|明鏡.*欄目|明镜.*栏目|ご視聴ありがとう|시청해 ?주셔서|^thanks? (?:you )?for watching/i;
export const isJunk = t => JUNK.test(t) || !/[\p{L}\p{N}]/u.test(t);

// 一段太長時依空格或標點拆成多句，時間按字數比例分配
export function splitSegment(seg, cjk) {
  const text = seg.text.trim();
  const max = cjk ? 14 : 48;
  if (text.length <= max) return [{ ...seg, text }];
  const parts = text.split(cjk ? /[\s,，。、！？!?；;]+/ : /(?<=[,.!?;])\s+/).filter(Boolean);
  const total = parts.reduce((n, p) => n + p.length, 0) || 1;
  let at = seg.start;
  return parts.map(p => {
    const d = (seg.end - seg.start) * p.length / total;
    const r = { start: at, end: at + d, text: p };
    at += d;
    return r;
  });
}

// 把一個聲音視窗的辨識結果，轉成要保留的句子，以及下一個視窗要往前走幾秒。
// 下一段一定從「最後一句結束的地方」接著聽，不能直接跳滿 30 秒，否則接縫的字會漏掉。
export function digest(chunks, winSec, isLast) {
  let segs = (chunks || []).map(c => ({
    start: c.timestamp?.[0] ?? 0,
    end: c.timestamp?.[1],
    text: (c.text || '').replace(/[♪♫♬]+|\[[^\]]*\]/g, '').trim(),
  })).filter(s => s.text);
  let advance = winSec;
  if (!isLast) {
    const last = segs[segs.length - 1];
    if (!last) advance = Math.min(winSec, 20);
    else if (last.end == null || last.end > winSec - 1.5) {
      if (segs.length > 1 && last.start > 5) { segs = segs.slice(0, -1); advance = last.start; } // 尾句可能被切斷，整句重聽
    } else advance = Math.max(5, last.end);
  }
  segs = segs.map(s => ({ ...s, end: Math.min(s.end ?? winSec, winSec) }));
  return { segs, advance };
}

// 這句話合理唱多久：有些模型會把一句拉得很長，把後面沒聽出來的部分蓋住
function sungEnd(h) {
  const cjk = (h.text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) || []).length;
  const words = h.text.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.min(h.end, h.start + 2 + cjk * 0.5 + words * 0.75);
}
export function findGaps(heard, total, min = 5) {
  const gaps = [];
  let at = 0;
  for (const h of [...heard].sort((a, b) => a.start - b.start)) {
    if (h.start - at >= min) gaps.push([at, h.start]);
    at = Math.max(at, sungEnd(h));
  }
  if (total - at >= min) gaps.push([at, total]);
  return gaps;
}

// 重寫後仍空著的地方，用舊歌詞補上。兩邊都是 [{t, text}]
export function keepOld(fresh, old) {
  const span = a => a.map((l, i) => ({ ...l, end: Math.min(sungEnd({ start: l.t, end: Infinity, text: l.text }), a[i + 1]?.t ?? Infinity) }));
  const f = span(fresh), out = [...fresh];
  for (const o of span(old)) {
    const sung = f.reduce((n, x) => n + Math.max(0, Math.min(o.end, x.end) - Math.max(o.t, x.t)), 0);
    const n = norm(o.text), near = f.some(x => x.end > o.t - 4 && x.t < o.end + 4 && (norm(x.text).includes(n) || n.includes(norm(x.text))));
    if (!near && sung / Math.max(0.5, o.end - o.t) < 0.3) out.push({ t: o.t, text: o.text });
  }
  return out.sort((a, b) => a.t - b.t);
}

const norm = t => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const FILLER = /^(thank you|thanks|you|bye|oh|okay|the end|music)[.!\s]*$/i;
// 把空白太久的地方單獨重聽一次。run(from, to) 回傳該段的 chunks，時間以該段開頭為 0
export async function fillGaps(heard, total, run, onGap) {
  const found = [];
  const gaps = findGaps(heard, total);
  for (let g = 0; g < gaps.length; g++) {
    let [from, to] = gaps[g];
    const near = heard.filter(h => h.end > from - 6 && h.start < to + 6).map(h => norm(h.text));
    while (to - from >= 2) {
      if (onGap?.(g + 1, gaps.length) === false) return found;
      const end = Math.min(to, from + WIN);
      const chunks = await run(from, end);
      if (!chunks) { from = end; continue; }
      const { segs, advance } = digest(chunks, end - from, end >= to);
      for (const s of segs) {
        const n = norm(s.text);
        if (isJunk(s.text) || FILLER.test(s.text)) continue;
        // 邊界重聽到前後句的殘句就不收
        const edge = s.start < 1.5 || from + s.end > to - 1.5;
        if (edge && near.some(x => x.includes(n))) continue;
        found.push({ start: from + s.start, end: from + s.end, text: s.text });
      }
      from += Math.max(2, advance);
    }
  }
  return found;
}

// 同一句連續出現太多次通常是模型卡住，最多留 4 次
export function pushLine(lines, line) {
  const tail = lines.slice(-4);
  if (tail.length === 4 && tail.every(l => l.text === line.text)) return false;
  lines.push(line);
  return true;
}

// 錄到的第幾秒 → 影片的第幾秒（使用者中途暫停、拖動時仍對得上）
export function mapTime(marks, sec) {
  let lo = 0, hi = marks.length - 1, k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (marks[m].a <= sec) { k = m; lo = m + 1; } else hi = m - 1;
  }
  return k < 0 ? sec : marks[k].v + (sec - marks[k].a);
}

// 連續降取樣到 16 kHz（先濾掉高頻，避免雜音混進人聲），湊滿 1600 點就輸出一塊
export class Resampler {
  constructor(from, out) {
    this.r = from / RATE; this.out = out; this.from = from;
    this.half = Math.ceil(12 * Math.max(1, this.r));
    this.buf = new Float32Array(this.half); this.next = this.half; // buf 開頭補半個濾波窗的靜音
    this.block = new Float32Array(1600); this.n = 0;
  }
  push(x) {
    const b = new Float32Array(this.buf.length + x.length);
    b.set(this.buf); b.set(x, this.buf.length);
    const fc = Math.min(1, 1 / this.r) * 0.95, H = this.half;
    let p = this.next;
    for (; p + H < b.length; p += this.r) {
      const c = Math.floor(p);
      let s = 0, w = 0;
      for (let k = c - H + 1; k <= c + H; k++) {
        const d = k - p, y = Math.PI * d * fc;
        const g = (Math.abs(y) < 1e-9 ? 1 : Math.sin(y) / y) * (0.5 + 0.5 * Math.cos(Math.PI * d / (H + 1)));
        s += b[k] * g; w += g;
      }
      this.block[this.n++] = s / w;
      if (this.n === 1600) { this.out(this.block); this.block = new Float32Array(1600); this.n = 0; }
    }
    const drop = Math.max(0, Math.floor(p) - H);
    this.buf = b.slice(drop); this.next = p - drop;
  }
}
