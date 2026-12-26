// ==UserScript==
// @name         聽歌寫詞（手機）
// @description  在 iPhone 的 Safari 播 YouTube Music 時，顯示 Mac 寫好的動態歌詞
// @version      1.1
// @match        https://music.youtube.com/*
// @run-at       document-end
// @grant        GM.xmlHttpRequest
// @noframes
// ==/UserScript==
// 只讀歌詞副本，不寫詞、不改檔。網址與通關碼在安裝時填入，不進 repo。
(() => {
  const URL_ = '__URL__', KEY = '__KEY__';
  if (window.top !== window || document.getElementById('lyric-phone')) return;

  /* ---------- 歌詞副本 ---------- */
  let db = { at: 0, songs: {} }, asked = 0, busy = false;
  const idb = (mode, f) => new Promise((ok, no) => {
    const o = indexedDB.open('lyric-phone', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('h');
    o.onerror = () => no(o.error);
    o.onsuccess = () => { const q = f(o.result.transaction('h', mode).objectStore('h')); q.onsuccess = () => { ok(q.result); o.result.close(); }; q.onerror = () => no(q.error); };
  });
  const post = body => new Promise((ok, no) => GM.xmlHttpRequest({
    method: 'POST', url: URL_, data: JSON.stringify({ k: KEY, ...body }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, timeout: 30000,
    onload: r => { try { ok(JSON.parse(r.responseText)); } catch { no(new Error('回應格式不對')); } }, onerror: () => no(new Error('連不上')), ontimeout: () => no(new Error('逾時')),
  }));
  async function pull() {
    if (busy) return;
    busy = true; asked = Date.now();
    try {
      const r = await post({ op: 'list', since: db.at });
      if (r.error) throw new Error(r.error === 'denied' ? '通關碼不對' : r.error);
      for (const s of r.songs) s.del ? delete db.songs[s.id] : db.songs[s.id] = s;
      db.at = r.at; fail = '';
      if (r.songs.length) { idb('readwrite', s => s.put(db, 'db')).catch(() => {}); find(); }
    } catch (e) { fail = Object.keys(db.songs).length ? '' : `讀不到歌詞：${e.message}`; }
    busy = false; if (!rows.length) blank();
  }
  let fail = '';

  /* ---------- 解析 ---------- */
  const HAN = /\p{Script=Han}/u, norm = s => (s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function parse(text) {
    const out = [];
    for (const row of text.split(/\r?\n/)) {
      const words = row.replace(/\[[^\]]*\]/g, '').trim();
      for (const t of row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) if (words) out.push({ t: +t[1] * 60 + +t[2], text: words });
    }
    out.sort((a, b) => a.t - b.t);
    return out.filter((l, i) => {
      const a = out[i - 1];
      if (!a || a.t !== l.t || a.zh || HAN.test(a.text) || !HAN.test(l.text)) return true;
      a.zh = l.text; return false;
    });
  }

  /* ---------- 畫面 ---------- */
  const set = (() => { try { return JSON.parse(localStorage.getItem('lyric-phone')) || {}; } catch { return {}; } })();
  const keep = () => { try { localStorage.setItem('lyric-phone', JSON.stringify(set)); } catch {} };
  const CSS = `:host{all:initial}*{box-sizing:border-box}
    .box{position:fixed;left:0;right:0;top:0;height:52vh;height:52svh;z-index:2147483000;display:flex;flex-direction:column;background:#1a2fb8;color:#fff;font:16px/1.4 "PingFang TC","Noto Sans TC",sans-serif;box-shadow:0 6px 24px #0008;-webkit-text-size-adjust:100%}
    .box.small{height:auto}.box.small .list{display:none}
    header{flex:none;display:flex;align-items:center;gap:8px;padding:6px 8px 6px 16px;background:#101d7a}
    b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .small b{white-space:normal}.small b.sing{color:#ffe14d}
    button{font:inherit;color:#fff;background:none;border:1px solid #4358dc;border-radius:6px;min-height:44px;padding:0 12px;white-space:nowrap;touch-action:manipulation}
    .list{flex:1 1 0;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
    .list:not(.empty)::before,.list:not(.empty)::after{content:'';display:block;height:18vh}
    .row{display:block;width:100%;text-align:left;border:0;border-radius:0;white-space:normal;font-size:20px;color:#aab6ff;padding:8px 16px}
    .row small{display:block;font-size:16px;color:#aab6ff}
    .row.now{color:#ffe14d;font-weight:700;font-size:23px}.row.now small{color:#fff;font-weight:400;font-size:18px}
    .empty{display:grid;place-items:center;text-align:center;padding:0 24px;font-size:20px;color:#cdd5ff}`;
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
  const host = el('div'); host.id = 'lyric-phone'; host.style.display = 'none';
  const root = host.attachShadow({ mode: 'open' }), style = el('style'); style.textContent = CSS;
  const box = el('div', 'box'), head = el('header'), name = el('b'), zhBtn = el('button'), mini = el('button'), list = el('div', 'list');
  head.append(name, zhBtn, mini); box.append(head, list); root.append(style, box); document.documentElement.append(host);
  let title = '', id = null, lines = [], rows = [], now = -2, touched = 0, sig = '';
  const small = () => !!set.small || !onPlayer();
  const onPlayer = () => location.pathname === '/watch';
  function place() { // 小條不要擋到網站的選單：首頁放在播放列上方，播放頁放在返回鍵下方
    if (!small()) { box.style.top = box.style.bottom = ''; return; }
    if (onPlayer()) { box.style.top = '56px'; box.style.bottom = ''; return; }
    const tops = ['ytmusic-miniplayer', 'ytmusic-player-bar'].map(q => document.querySelector(q)?.getBoundingClientRect()).filter(b => b && b.height > 30 && b.height < 160 && b.top > innerHeight / 2).map(b => b.top);
    box.style.top = 'auto'; box.style.bottom = `${tops.length ? Math.round(innerHeight - Math.min(...tops)) : 72}px`;
  }
  function heading() {
    place();
    const s = small(), line = s && rows.length && now >= 0 ? lines[now] : null;
    box.classList.toggle('small', s); name.classList.toggle('sing', !!line);
    name.textContent = line ? line.text + (line.zh && set.zh !== false ? `\n${line.zh}` : '') : rows.length ? title : `${title}（無歌詞）`;
    name.style.whiteSpace = line ? 'pre-line' : '';
    mini.textContent = s ? '放大' : '縮小'; mini.hidden = !onPlayer(); mini.style.display = mini.hidden ? 'none' : '';
    zhBtn.textContent = set.zh === false ? '中文：關' : '中文：開'; zhBtn.style.display = s ? 'none' : '';
  }
  mini.onclick = () => { set.small = !set.small; keep(); now = -2; heading(); };
  zhBtn.onclick = () => { set.zh = set.zh === false; keep(); draw(lines); };
  for (const e of ['touchstart', 'wheel']) list.addEventListener(e, () => { touched = Date.now(); }, { passive: true });
  function blank() { list.replaceChildren(el('span', '', fail || (busy && !db.at ? '讀取歌詞中…' : '無歌詞'))); }
  function draw(next) {
    lines = next; now = -2;
    rows = lines.map(l => { const b = el('button', 'row', l.text); if (l.zh && set.zh !== false) b.append(el('small', '', l.zh)); b.onclick = () => { const v = video(); if (v) { v.currentTime = Math.max(0, l.t + gap); touched = 0; } }; return b; });
    list.classList.toggle('empty', !rows.length);
    if (rows.length) list.replaceChildren(...rows); else blank();
    list.scrollTop = 0; heading();
  }

  /* ---------- 現在播哪一首 ---------- */
  const text = (...qs) => { for (const q of qs) { const t = document.querySelector(q)?.textContent.trim(); if (t) return t; } return ''; };
  const video = () => document.querySelector('video');
  const meta = () => navigator.mediaSession?.metadata;
  function playing() {
    const link = document.querySelector('#movie_player a.ytp-title-link');
    let v = null;
    try { v = new URL(link.href).searchParams.get('v'); } catch {}
    if (!v && onPlayer()) v = new URLSearchParams(location.search).get('v');
    return { id: v, title: text('ytmusic-miniplayer .ytmusicTrackInfoTitle', 'ytmusic-player-bar .title', 'ytmusic-player-controls .song-title', '.ytmusicTrackInfoTitle') || meta()?.title || link?.textContent.trim() || document.title.replace(/\s*[|-]\s*YouTube Music$/, '').replace(/^YouTube Music$/, '') };
  }
  const artist = () => meta()?.artist || text('ytmusic-miniplayer a.ytAttributedStringLink');
  function find() {
    const t = norm(title), a = norm(artist()), same = Object.values(db.songs).filter(s => norm(s.title) === t);
    const s = same.find(x => x.id === id) || same.find(x => !x.id.startsWith('f:') && (!x.artist || !a || norm(x.artist) === a)) || same.find(x => x.id.startsWith('f:'));
    const g = s ? s.lrc : '';
    if (g === sig) return;
    sig = g; draw(g ? parse(g) : []);
  }

  /* ---------- 時間 ---------- */
  // 連續播放時秒數可能接著上一首往下加，和畫面上的時間差太多時以畫面為準
  let gap = 0, seen = null;
  function bar() {
    const m = text('ytmusic-miniplayer .ytMusicMiniPlayerTimeInfo', 'ytmusic-player-bar .time-info').match(/^(?:(\d+):)?(\d+):(\d\d)/);
    if (m) return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3];
    return Number(document.querySelector('ytmusic-player-bar #progress-bar')?.getAttribute('aria-valuenow') ?? NaN);
  }
  let wake = null;
  async function awake(on) { // 看歌詞時不讓螢幕自動關，因為一鎖屏歌就會停
    try {
      if (on && !wake && navigator.wakeLock) { wake = 'asking'; wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
      if (!on && wake?.release) { const w = wake; wake = null; await w.release(); }
    } catch { wake = null; }
  }
  function tick() {
    const p = playing(), v = video();
    if (p.title !== title || p.id !== id) {
      ({ title, id } = p); host.style.display = title && v ? '' : 'none'; sig = null; gap = 0; seen = null; find();
      if (!rows.length && Date.now() - asked > 20000) pull();
    }
    if (!v || !title) return;
    if (box.classList.contains('small') !== small()) { now = -2; heading(); }
    awake(!v.paused && rows.length > 0 && !document.hidden);
    if (!rows.length) return;
    const b = bar();
    if (Number.isFinite(b) && b !== seen) { seen = b; gap = Math.abs(v.currentTime - b) > 3 ? v.currentTime - b : 0; }
    const t = v.currentTime - gap + 0.15;
    let k = -1;
    while (k + 1 < lines.length && lines[k + 1].t <= t) k++;
    if (k === now) return;
    rows.forEach((r, i) => r.classList.toggle('now', i === k)); now = k; heading();
    if (Date.now() - touched > 4000 && !small()) {
      const r = rows[Math.max(0, k)];
      list.scrollTo({ top: r.offsetTop - list.offsetTop - list.clientHeight / 2 + r.offsetHeight / 2, behavior: 'smooth' });
    }
  }
  // 切到別的 App 或鎖屏時 iPhone 會把影片暫停；剛離開的幾秒內幫忙接著播，之後使用者自己按暫停就不干預
  let lastOn = 0, hidAt = 0, was = false;
  const resume = () => { const v = video(); if (document.hidden && was && v?.paused && Date.now() - hidAt < 6000) v.play().catch(() => {}); };
  setInterval(() => { const v = video(); if (v && !v.paused && !document.hidden) lastOn = Date.now(); }, 200);
  document.addEventListener('pause', e => { if (e.target === video()) { resume(); setTimeout(resume, 50); } }, true); // iOS 可能先暫停才通知離開
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { hidAt = 0; return pull(); }
    hidAt = Date.now(); was = Date.now() - lastOn < 1500;
    for (const ms of [0, 100, 300, 700, 1500, 3000, 5000]) setTimeout(resume, ms);
  });

  idb('readonly', s => s.get('db')).then(d => { if (d?.songs) { db = d; sig = null; find(); } }).catch(() => {}).finally(pull);
  setInterval(tick, 200); setInterval(() => { if (!document.hidden) pull(); }, 120000);
})();
