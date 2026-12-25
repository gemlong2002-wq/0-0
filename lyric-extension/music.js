// 在 YouTube Music 播歌時，顯示「歌詞」資料夾裡同名的動態歌詞
(async () => {
  let up = false;
  try { up = (await chrome.runtime.sendMessage({ type: 'hello' }))?.up; } catch {}
  if (up) return setTimeout(() => location.reload(), 1500); // 助手剛自動更新，重新整理一次即可

  let shift = {}, small = false, pip = null, auto = true, note = '';
  let title = null, id = null, raw = null, lines = [], rows = [], now = -1, touched = 0;

  const norm = s => (s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function parseLrc(text) {
    const out = [];
    for (const row of text.replace(/^\ufeff/, '').split(/\r?\n/)) {
      const tags = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const words = row.replace(/\[[^\]]*\]/g, '').trim();
      for (const t of tags) if (words) out.push({ t: +t[1] * 60 + +t[2], text: words });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  /* ---------- 畫面 ---------- */
  const CSS = `
    *{box-sizing:border-box}
    .box{position:fixed;right:20px;bottom:92px;width:min(400px,calc(100vw - 40px));height:min(460px,calc(100vh - 190px));z-index:9999;display:flex;flex-direction:column;background:#1a2fb8;color:#fff;border-radius:10px;overflow:hidden;font:16px/1.45 "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;box-shadow:0 10px 36px #0009}
    .box.small{height:auto}.box.small .list,.box.small .tune{display:none}
    .box.pip{position:static;width:100%;height:100vh;border-radius:0;box-shadow:none}
    header{flex:none;display:flex;align-items:center;gap:6px;padding:8px 8px 8px 16px;background:#101d7a}
    b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
    .small b.sing{color:#ffe14d;white-space:normal}
    button{font:inherit;font-size:14px;color:#fff;background:none;border:1px solid #4358dc;border-radius:6px;min-height:36px;padding:0 10px;cursor:pointer;white-space:nowrap}
    button:hover{border-color:#cdd5ff}
    button[hidden]{display:none}
    .bak{background:#ffe14d;color:#14195a;border-color:#ffe14d;font-weight:700}
    :focus-visible{outline:3px solid #ffe14d;outline-offset:1px}
    .list{flex:1 1 0;min-height:0;overflow-y:auto;scrollbar-width:thin;scrollbar-color:#4358dc transparent}
    .list:not(.empty)::before,.list:not(.empty)::after{content:'';display:block;height:130px}
    .row{display:block;width:100%;text-align:left;border:0;border-radius:0;white-space:normal;font-size:20px;font-weight:500;color:#aab6ff;padding:9px 16px;min-height:44px;transition:color .2s}
    .row.now{color:#ffe14d;font-weight:700;font-size:23px}
    .list.empty{display:grid;place-items:center;text-align:center;padding:0 24px;font-size:20px;color:#cdd5ff}
    .tune{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 16px;background:#101d7a;font-size:14px;color:#cdd5ff}
    .tune span{flex:1 1 100%}
    .tune button:disabled{display:none}
    @media(prefers-reduced-motion:reduce){.row{transition:none}}
  `;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const host = el('div'), root = host.attachShadow({ mode: 'open' });
  const css = new CSSStyleSheet(); css.replaceSync(':host{all:initial}' + CSS);
  root.adoptedStyleSheets = [css];
  const box = el('div', 'box'), head = el('header'), name = el('b');
  const mini = el('button'), top = el('button'), sw = el('button'), back = el('button', '', '叫出 Chrome'), bak = el('button', 'bak', '自動存進歌詞資料夾');
  const list = el('div', 'list'), tune = el('div', 'tune'), info = el('span');
  const slow = el('button', '', '歌詞慢 0.5'), fast = el('button', '', '歌詞快 0.5');
  head.append(name, mini, back, top); tune.append(info, sw, slow, fast, bak); box.append(head, list, tune); root.append(box);
  host.style.display = 'none';
  document.documentElement.append(host);

  const put = o => { try { chrome.storage.local.set(o); } catch {} };
  function layout() {
    box.classList.toggle('small', small && !pip); box.classList.toggle('pip', !!pip);
    mini.hidden = !!pip; mini.textContent = small ? '放大' : '縮小';
    top.textContent = pip ? '關閉小視窗' : '永遠在最前'; back.hidden = !pip; top.hidden = !pip && !window.documentPictureInPicture;
    now = -2; heading(); showBak();
  }
  function heading() { // 縮小時，標題列改放正在唱的那句
    const line = small && !pip && rows.length && now >= 0 ? lines[now].text : '';
    name.textContent = line || (small && !pip && title && !rows.length ? `${title}（${note || '無歌詞'}）` : title || '');
    name.classList.toggle('sing', !!line);
  }
  back.onclick = () => chrome.runtime.sendMessage({ type: 'show' }).catch(() => {});
  mini.onclick = () => { small = !small; put({ small }); layout(); };
  top.onclick = async () => {
    if (pip) return pip.close();
    let w;
    try { w = await documentPictureInPicture.requestWindow({ width: 400, height: 460 }); } catch { return; }
    const sheet = new w.CSSStyleSheet(); sheet.replaceSync('body{margin:0;background:#1a2fb8}' + CSS);
    w.document.adoptedStyleSheets = [sheet];
    w.document.title = '歌詞';
    w.document.body.append(box); pip = w; layout();
    // 切到別的分頁或程式時，原網頁的計時會變慢，改用小視窗自己的計時
    w.setInterval(tick, 150);
    w.addEventListener('pagehide', () => { pip = null; root.append(box); layout(); });
  };
  const move = d => { if (!title) return; shift[title] = Math.round(((shift[title] || 0) + d) * 10) / 10; put({ shift }); now = -2; tuneText(); };
  slow.onclick = () => move(0.5); fast.onclick = () => move(-0.5);
  function tuneText() {
    const s = shift[title] || 0;
    info.textContent = rows.length && note ? note : !rows.length ? '' : s ? `已調${s > 0 ? '慢' : '快'} ${Math.abs(s)} 秒` : '沒對準時可微調';
    info.hidden = !info.textContent; sw.textContent = `自動寫詞：${auto ? '開' : '關'}`;
  }
  sw.onclick = () => { auto = !auto; put({ auto }); if (!auto) kill('off'); else note = ''; say(note); };
  function say(t) { // 沒歌詞時顯示在中間，有歌詞時顯示在下方
    note = t; if (!rows.length) list.replaceChildren(el('span', '', t || '無歌詞'));
    tuneText(); heading();
  }
  for (const e of ['wheel', 'pointerdown']) list.addEventListener(e, () => { touched = Date.now(); }, { passive: true });

  /* ---------- 現在播哪一首 ---------- */
  // YouTube Music 常改版面，所以多準備幾個來源，任何一個讀得到就行
  const text = q => document.querySelector(q)?.textContent.trim() || '';
  function playing() {
    const link = document.querySelector('#movie_player a.ytp-title-link');
    const title = text('ytmusic-miniplayer .ytmusicTrackInfoTitle') || text('ytmusic-player-bar .title')
      || navigator.mediaSession?.metadata?.title || link?.textContent.trim() || '';
    let id = null;
    try { id = new URL(link.href).searchParams.get('v'); } catch {}
    if (!id && location.pathname === '/watch') id = new URLSearchParams(location.search).get('v');
    return { id, title };
  }
  const length = () => { // 這首歌多長（秒）
    const m = text('ytmusic-miniplayer .ytMusicMiniPlayerTimeInfo').match(/\/\s*(?:(\d+):)?(\d+):(\d\d)/);
    return m ? (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3] : Number(document.querySelector('ytmusic-player-bar #progress-bar')?.getAttribute('aria-valuemax')) || 0;
  };
  const artist = () => navigator.mediaSession?.metadata?.artist || text('ytmusic-miniplayer a.ytAttributedStringLink');
  function barTime() {
    const m = text('ytmusic-miniplayer .ytMusicMiniPlayerTimeInfo').match(/^(?:(\d+):)?(\d+):(\d\d)/);
    if (m) return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3];
    return Number(document.querySelector('ytmusic-player-bar #progress-bar')?.getAttribute('aria-valuenow') ?? NaN);
  }
  function draw(next, keep) { // next：歌詞陣列
    const top0 = list.scrollTop;
    lines = next || []; now = -2;
    rows = lines.map(l => { const b = el('button', 'row', l.text); b.onclick = () => seek(l.t); return b; });
    list.classList.toggle('empty', !rows.length);
    list.replaceChildren(...(rows.length ? rows : [el('span', '', note || '無歌詞')]));
    list.scrollTop = keep ? top0 : 0;
    slow.disabled = fast.disabled = !rows.length;
    heading(); tuneText();
  }
  // 順序：資料夾裡同名的 .lrc → 助手自己寫好的 → 沒有
  let source = null; // null 還沒查完、'file'、'auto'、'none'
  async function look() {
    const t = title, v = id;
    if (!t) return;
    let r, mine;
    try {
      r = await chrome.runtime.sendMessage({ type: 'lrc', title: t, artist: artist() });
      mine = v && (await chrome.storage.local.get(`auto:${v}`))[`auto:${v}`];
    } catch { return; }
    if (t !== title || v !== id || !r) return;
    if (mine && mine.title !== t) mine = null; // 換歌瞬間編號可能還是上一首的
    const file = parseLrc(r.texts.find(x => belongs(x, v)) || ''), use = file.length ? file : mine?.lines || [];
    source = file.length ? 'file' : use.length ? 'auto' : 'none';
    tries = mine?.tries || 0;
    const sig = JSON.stringify(use);
    if (sig === raw || (!use.length && rows.length)) return; // 正在寫的半成品不要清掉
    raw = sig; if (use.length) note = '';
    draw(use);
  }
  let tries = 0;
  // 自動存的檔案帶有影片編號和歌手，同名但不同歌手的歌不能拿來用；自己做的檔案沒有標記，照用
  const tag = (x, k) => x.match(new RegExp(`^\\ufeff?\\[${k}:(.*)\\]`, 'm'))?.[1];
  function belongs(x, v) {
    const y = tag(x, 'yt'), a = tag(x, 'ar'), now = artist();
    return !y || y === v || !a || !now || norm(a) === norm(now);
  }

  /* ---------- 把自動寫好的歌詞存進「歌詞」資料夾 ---------- */
  let dir = null, granted = false, saving = false;
  const idb = (mode, f) => new Promise((ok, no) => {
    const o = indexedDB.open('lyric-helper', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('h');
    o.onerror = () => no(o.error);
    o.onsuccess = () => { const q = f(o.result.transaction('h', mode).objectStore('h')); q.onsuccess = () => { ok(q.result); o.result.close(); }; q.onerror = () => no(q.error); };
  });
  const allowed = async ask => { try { return !!dir && (await dir[ask ? 'requestPermission' : 'queryPermission']({ mode: 'readwrite' })) === 'granted'; } catch { return false; } };
  function showBak() { bak.hidden = granted || !!pip || !window.showDirectoryPicker; }
  bak.onclick = async () => {
    try {
      if (dir) granted = await allowed(true);
      else {
        const d = await window.showDirectoryPicker({ id: 'lyrics', mode: 'readwrite' });
        if (d.name.normalize('NFC') !== '歌詞') { info.hidden = false; info.textContent = `選到「${d.name}」了，請選 OneDrive 裡的「歌詞」資料夾`; return; }
        dir = d; await idb('readwrite', s => s.put(d, 'dir')); granted = await allowed(true);
      }
    } catch { return; } // 按了取消
    showBak(); backup();
  };
  const stamp = t => { const c = Math.round(t * 100), p = n => String(n).padStart(2, '0'); return `[${p(Math.floor(c / 6000))}:${p(Math.floor(c / 100) % 60)}.${p(c % 100)}]`; };
  const clean = t => t.replace(/[\\/:*?"<>|]/g, ' ').trim();
  async function exists(name) { try { return await (await (await dir.getFileHandle(name)).getFile()).text(); } catch { return null; } }
  async function backup() {
    if (saving || !(granted = await allowed())) return showBak();
    saving = true;
    let n = 0;
    try {
      for (const [k, e] of Object.entries(await chrome.storage.local.get())) {
        if (!k.startsWith('auto:') || !e.lines?.length || e.filed) continue;
        const v = k.slice(5);
        let name = `${clean(e.title)}.lrc`, old = await exists(name);
        if (old && tag(old, 'yt') !== v && e.artist && tag(old, 'ar') && norm(tag(old, 'ar')) !== norm(e.artist)) { name = `${clean(`${e.title} - ${e.artist}`)}.lrc`; old = await exists(name); }
        if (!old) { // 已經有檔案就不動它
          const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
          await w.write('\ufeff' + [`[ti:${e.title}]`, ...(e.artist ? [`[ar:${e.artist}]`] : []), `[yt:${v}]`, ...e.lines.map(l => stamp(l.t) + l.text)].join('\n'));
          await w.close(); n++;
        }
        await chrome.storage.local.set({ [k]: { ...e, filed: true } });
      }
    } catch (x) { console.warn('歌詞存檔失敗', x); }
    saving = false; showBak();
    if (n && rows.length && !note) { info.hidden = false; info.textContent = `已存進歌詞資料夾 ${n} 首`; setTimeout(tuneText, 6000); }
  }

  /* ---------- 時間 ---------- */
  // 連續播放時，播放器的秒數偶爾會接著上一首往下加；和畫面進度條差太多時以進度條為準
  let gap = 0, seenBar = null;
  const video = () => document.querySelector('video');
  function clock() {
    const v = video(); if (!v) return null;
    const bar = barTime();
    if (Number.isFinite(bar) && bar !== seenBar) { seenBar = bar; gap = Math.abs(v.currentTime - bar) > 3 ? v.currentTime - bar : 0; }
    return v.currentTime - gap;
  }
  function seek(t) { const v = video(); if (v) { v.currentTime = Math.max(0, t + (shift[title] || 0) + gap); touched = 0; } }

  /* ---------- 自動寫詞：把正在播的聲音交給本機引擎 ---------- */
  // 只收「從頭播到尾」的歌；中途快轉、變速就放棄這次，下次從頭播再寫
  let port = null, rec = null, pumpOf = null, lastData = 0;
  const jobs = new Map(); // 寫詞工作 → 歌曲
  const mine = r => r && r.id === id && r.title === title;
  const post = m => { try { port?.postMessage(m); } catch { port = null; } };

  async function connect() {
    if (port) return true;
    const r = await chrome.runtime.sendMessage({ type: 'engine' }).catch(() => null);
    if (!r?.ok) return false;
    port ??= chrome.runtime.connect({ name: 'lyric' });
    port.onDisconnect.addListener(() => { port = null; for (const x of jobs.values()) x.dead = true; jobs.clear(); });
    port.onMessage.addListener(m => {
      if (m.type === 'model') { if (rec && mine(rec) && !rows.length) say(`第一次使用，準備辨識模型 ${Math.round(m.got / m.total * 100)}%`); return; }
      const j = jobs.get(m.job); if (!j) return;
      if (m.type === 'lines' && mine(j) && source === 'none') { note = '正在寫詞，第一次會比歌聲慢'; draw(m.lines, true); }
      if (m.type === 'done') {
        jobs.delete(m.job);
        const has = m.lines.length > 0;
        put({ [`auto:${j.id}`]: has ? { title: j.title, artist: j.artist, lines: m.lines, lang: m.lang, at: Date.now() } : { title: j.title, lines: [], tries: j.tries + 1, at: Date.now() } });
        if (has) setTimeout(backup, 500);
        if (mine(j) && source === 'none') { note = ''; if (has) { source = 'auto'; raw = JSON.stringify(m.lines); draw(m.lines, true); } else say('這首沒聽到歌詞'); }
      }
      if (m.type === 'fail') { jobs.delete(m.job); j.dead = true; if (mine(j)) say(/memory|alloc/i.test(m.message) ? '記憶體不足，這首沒寫成' : '寫詞引擎出錯，下次播再試'); }
    });
    return true;
  }
  const WHY = { seek: '中途跳過，從頭播完整首才會寫詞', rate: '變速播放時不寫詞' };
  function kill(why) {
    if (!rec || rec.dead) return;
    rec.dead = true; rec.hold = []; rec.why = WHY[why] || '';
    if (rec.job) { post({ cmd: 'drop', job: rec.job }); jobs.delete(rec.job); }
    if (mine(rec) && source === 'none') { if (rows.length) draw([]); say(rec.why); }
  }
  function close() { // 一首播完或換歌
    const r = rec; rec = null;
    if (!r || r.dead) return;
    if (r.job && r.dur && r.t >= r.dur * 0.95) post({ cmd: 'end', job: r.job });
    else { rec = r; kill(''); rec = null; }
  }
  function feed(rate, pcm, t) {
    const v = video(); if (!v) return;
    if (rec && (t < rec.t - 0.3 || t > rec.t + 3)) { // 時間往回跳＝換歌或重播；往前跳＝快轉
      if (t < 5) close(); else kill('seek');
    }
    if (!rec) { if (t > 5) { rec = { dead: true, t, late: true }; return; } rec = { t, hold: [], born: Date.now() }; }
    rec.t = t;
    if (rec.dead) return;
    if (v.playbackRate !== 1) return kill('rate');
    const by = new Uint8Array(pcm.buffer), b64 = by.toBase64 ? by.toBase64() : btoa(Array.from(by, x => String.fromCharCode(x)).join(''));
    const m = { cmd: 'audio', rate, t, b64 };
    rec.job ? post({ ...m, job: rec.job }) : rec.hold.push(m);
  }
  async function decide() { // 歌名和編號穩定、確定沒有歌詞，才開始寫；之前的聲音先留著，不會漏前奏
    const r = rec;
    if (!r) return;
    if (r.id === undefined) {
      if (r.late) { if (source === 'none' && auto && !rows.length && note === '') say('從頭播一次，就會自動寫詞'); return; }
      if (Date.now() - r.born < 1500 || !id || source === null) return;
      Object.assign(r, { id, title, artist: artist() });
    }
    if (!mine(r) && r.dead && r.t < 5 && id && source !== null) { rec = null; return; } // 開頭幾秒就切歌，新歌重新來過
    if (!mine(r) && r.t < 20 && !r.dead && id && source !== null) Object.assign(r, { id, title, artist: artist() }); // 開頭歌名、編號更新得慢，跟上就好
    if (!mine(r)) { if (r.t < (r.dur || 0) * 0.9) kill(''); return; } // 歌名換了但聲音還在播前一首的尾巴，留著
    r.dur = length() || r.dur;
    if (source === 'none' && auto && !rows.length && !note && (r.why || r.job)) say(r.why || '正在寫詞…');
    if (r.dead || r.job || r.asking) return;
    if (!auto || source !== 'none' || tries >= 2 || jobs.size >= 3 || (r.dur && (r.dur < 40 || r.dur > 900))) {
      if (r.hold.length > 60) r.hold = []; // 不需要寫，別佔記憶體
      if (r.hold.length === 0 || source !== 'none' || !auto) { r.dead = true; r.hold = []; }
      if (source === 'none' && auto && jobs.size >= 3) say('前面的歌還在寫，這首下次再寫');
      return;
    }
    r.asking = true;
    const up = await connect(); r.asking = false;
    if (!up || r.dead) return;
    r.job = `${r.id}-${Date.now()}`; r.tries = tries; jobs.set(r.job, r);
    post({ cmd: 'begin', job: r.job });
    r.hold.forEach(m => post({ ...m, job: r.job })); r.hold = [];
    if (mine(r) && !rows.length) say('正在寫詞…');
  }
  async function pump(v) {
    let track;
    try { track = v.captureStream().getAudioTracks()[0]; } catch { pumpOf = 'blocked'; return; } // 受保護的歌不處理
    if (!track) return;
    const rd = new MediaStreamTrackProcessor({ track, maxBufferSize: 200 }).readable.getReader(), me = pumpOf = { v, rd, track };
    lastData = Date.now();
    let buf = null, n = 0, rate = 0;
    try {
      while (pumpOf === me) {
        const { value: a, done } = await rd.read();
        if (done) break;
        lastData = Date.now();
        const len = a.numberOfFrames, one = new Float32Array(len), mix = new Float32Array(len), ch = a.numberOfChannels;
        for (let c = 0; c < ch; c++) { a.copyTo(one, { planeIndex: c, format: 'f32-planar' }); for (let i = 0; i < len; i++) mix[i] += one[i] / ch; }
        if (a.sampleRate !== rate) { rate = a.sampleRate; buf = new Int16Array(rate / 2); n = 0; }
        a.close();
        if (v.paused || document.querySelector('#movie_player.ad-showing')) continue;
        for (let i = 0; i < len; i++) {
          buf[n++] = Math.max(-1, Math.min(1, mix[i])) * 32767;
          if (n === buf.length) { const t = clock(); if (t != null) feed(rate, buf.slice(), t); n = 0; }
        }
      }
    } catch { /* 音軌斷掉，下面會重接 */ }
    track.stop(); if (pumpOf === me) pumpOf = null;
  }
  function watch() { // 換歌時音軌可能悄悄斷掉，播放中 1 秒沒資料就重接
    const v = video();
    if (!auto) { if (pumpOf?.rd) { pumpOf.rd.cancel().catch(() => {}); pumpOf = null; } return; }
    if (!v || v.paused) { if (rec?.job && rec.dur && rec.t >= rec.dur - 2) close(); return; }
    if (pumpOf === 'blocked') return;
    if (!pumpOf || pumpOf.v !== v || Date.now() - lastData > 1000) { pumpOf?.rd?.cancel().catch(() => {}); pumpOf = null; pump(v); }
    decide();
  }

  function tick() {
    const p = playing();
    if (p.title !== title || p.id !== id) {
      ({ title, id } = p); host.style.display = title ? '' : 'none';
      source = null; raw = null; note = ''; tries = 0; draw([]); look();
    }
    if (!rows.length) return;
    const c = clock(); if (c == null) return;
    const t = c - (shift[title] || 0) + 0.15;
    let k = -1;
    while (k + 1 < lines.length && lines[k + 1].t <= t) k++;
    if (k === now) return;
    rows.forEach((r, i) => r.classList.toggle('now', i === k)); now = k; heading();
    if (Date.now() - touched > 4000 && !(small && !pip)) {
      const r = rows[Math.max(0, k)];
      list.scrollTo({ top: r.offsetTop - list.offsetTop - list.clientHeight / 2 + r.offsetHeight / 2, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  const s = await chrome.storage.local.get(['shift', 'small', 'auto']);
  shift = s.shift || {}; small = !!s.small; auto = s.auto !== false;
  try { dir = await idb('readonly', s => s.get('dir')) || null; } catch {}
  granted = await allowed(); backup();
  layout(); setInterval(tick, 150); setInterval(look, 5000); setInterval(watch, 300);
})();
