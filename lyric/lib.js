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
// 被視窗尾端切斷的最後一句先不收，留給下一個視窗重聽。
export function digest(chunks, winSec, isLast) {
  let segs = (chunks || []).map(c => ({
    start: c.timestamp?.[0] ?? 0,
    end: c.timestamp?.[1],
    text: (c.text || '').trim(),
  }));
  let advance = winSec;
  if (!isLast && segs.length > 1) {
    const last = segs[segs.length - 1];
    const cut = last.end == null || last.end > winSec - 0.6;
    if (cut && last.start > 5) {
      segs = segs.slice(0, -1);
      advance = last.start;
    }
  }
  segs = segs.map(s => ({ ...s, end: Math.min(s.end ?? winSec, winSec) })).filter(s => s.text);
  return { segs, advance };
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
