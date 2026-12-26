// 聲音指紋：只留頻譜上的高點（第幾格、哪個頻率），還原不出聲音。iPhone App 的 Fingerprint.swift 用同一套算法，改這裡要一起改
var LyricFP = (() => {
  const SR = 8000, N = 1024, HOP = 256, BANDS = [16, 32, 52, 80, 120, 180, 270, 400], NEAR = 5;
  const win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const cos = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), sin = Float64Array.from({ length: N / 2 }, (_, i) => Math.sin(2 * Math.PI * i / N));
  const rev = Uint16Array.from({ length: N }, (_, i) => { let r = 0; for (let b = 0; b < 10; b++) if (i >> b & 1) r |= 1 << (9 - b); return r; });
  const re = new Float64Array(N), im = new Float64Array(N);
  function fft() {
    for (let s = 2; s <= N; s <<= 1) for (let i = 0, h = s >> 1, k = N / s; i < N; i += s) for (let j = 0; j < h; j++) {
      const c = cos[j * k], d = -sin[j * k], a = i + j, b = a + h, x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
  // 每格每個頻帶取最強的一點；比前後 NEAR 格同頻帶都強才算高點
  class Peaks {
    constructor() { this.buf = new Float32Array(0); this.rows = []; this.frame = 0; this.out = []; }
    push(x) {
      const b = new Float32Array(this.buf.length + x.length); b.set(this.buf); b.set(x, this.buf.length);
      let p = 0;
      for (; p + N <= b.length; p += HOP) this.one(b, p);
      this.buf = b.slice(p);
    }
    one(b, p) {
      for (let i = 0; i < N; i++) { re[rev[i]] = b[p + i] * win[i]; im[i] = 0; }
      fft();
      const row = [];
      for (let k = 0; k + 1 < BANDS.length; k++) {
        let best = 0, at = 0;
        for (let f = BANDS[k]; f < BANDS[k + 1]; f++) { const m = re[f] * re[f] + im[f] * im[f]; if (m > best) { best = m; at = f; } }
        row.push([best, at]);
      }
      this.rows.push(row); this.frame++;
      if (this.rows.length > 2 * NEAR + 1) this.rows.shift();
      if (this.rows.length < 2 * NEAR + 1) return;
      const t = this.frame - 1 - NEAR, mid = this.rows[NEAR];
      for (let k = 0; k < mid.length; k++) {
        const m = mid[k][0]; let ok = m > 1e-4;
        for (let i = 0; ok && i < this.rows.length; i++) if (i !== NEAR && (i < NEAR ? this.rows[i][k][0] >= m : this.rows[i][k][0] > m)) ok = false;
        if (ok) this.out.push([t, mid[k][1]]);
      }
    }
  }
  // 降到 8 kHz（先濾掉高頻）
  class Down {
    constructor(from) { this.r = from / SR; this.half = Math.ceil(8 * this.r); this.buf = new Float32Array(this.half); this.next = this.half; }
    push(x) {
      const b = new Float32Array(this.buf.length + x.length); b.set(this.buf); b.set(x, this.buf.length);
      const out = [], H = this.half, fc = 0.92 / this.r; let p = this.next;
      for (; p + H < b.length; p += this.r) {
        const c = Math.floor(p); let s = 0, w = 0;
        for (let k = c - H + 1; k <= c + H; k++) { const d = k - p, y = Math.PI * d * fc, g = (Math.abs(y) < 1e-9 ? 1 : Math.sin(y) / y) * (0.5 + 0.5 * Math.cos(Math.PI * d / (H + 1))); s += b[k] * g; w += g; }
        out.push(s / w);
      }
      const drop = Math.max(0, Math.floor(p) - H); this.buf = b.slice(drop); this.next = p - drop;
      return Float32Array.from(out);
    }
  }
  // 每點 4 個位元組：時間 2、頻率 2
  const pack = a => { const u = new Uint16Array(a.length * 2); a.forEach(([t, f], i) => { u[2 * i] = t; u[2 * i + 1] = f; }); return btoa(Array.from(new Uint8Array(u.buffer), c => String.fromCharCode(c)).join('')); };
  const unpack = s => { const b = Uint8Array.from(atob(s), c => c.charCodeAt(0)), u = new Uint16Array(b.buffer); return Array.from({ length: u.length / 2 }, (_, i) => [u[2 * i], u[2 * i + 1]]); };
  const FAN = 6, FAR = 63;
  function hashes(peaks, f) { for (let i = 0; i < peaks.length; i++) for (let j = i + 1, n = 0; j < peaks.length && n < FAN; j++) { const d = peaks[j][0] - peaks[i][0]; if (d < 1) continue; if (d > FAR) break; n++; f(peaks[i][1] * 32768 + peaks[j][1] * 64 + d, peaks[i][0]); } }
  class Index {
    constructor() { this.map = new Map(); }
    add(id, peaks) { hashes(peaks, (h, t) => { let a = this.map.get(h); if (!a) this.map.set(h, a = []); a.push([id, t]); }); }
    // 回傳 { id, at（這段聲音開頭在歌裡的秒數）, score, next（第二名的分數） }
    find(peaks) {
      const n = new Map();
      hashes(peaks, (h, t) => { for (const [id, s] of this.map.get(h) || []) { let m = n.get(id); if (!m) n.set(id, m = new Map()); m.set(s - t, (m.get(s - t) || 0) + 1); } });
      const best = [...n].map(([id, m]) => { let s = 0, o = 0; for (const [k, v] of m) { const x = v + (m.get(k + 1) || 0); if (x > s) { s = x; o = v >= (m.get(k + 1) || 0) ? k : k + 1; } } return { id, score: s, at: o * HOP / SR }; }).sort((a, b) => b.score - a.score);
      return best[0] ? { ...best[0], next: best[1]?.score || 0 } : null;
    }
  }
  return { SR, HOP, Peaks, Down, Index, pack, unpack };
})();
