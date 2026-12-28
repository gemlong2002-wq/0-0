// 在 YouTube Music 播歌時，顯示「歌詞」資料夾裡同名的動態歌詞
(async () => {
  let up = false, view = false, write = false; // view：這台讀手機那份副本（Windows）；write：也會寫詞
  try { ({ up, view, write } = await chrome.runtime.sendMessage({ type: 'hello' })); } catch {}
  if (up) return setTimeout(() => location.reload(), 1500); // 助手剛自動更新，重新整理一次即可

  let shift = {}, copied = '', small = false, pip = null, auto = true, zh = false, note = '';
  let title = null, id = null, raw = null, lines = [], rows = [], now = -1, touched = 0;

  const norm = s => (s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const HAN = /\p{Script=Han}/u;
  function parseLrc(text) {
    const out = [];
    for (const row of text.replace(/^\ufeff/, '').split(/\r?\n/)) {
      const tags = [...row.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const words = row.replace(/\[[^\]]*\]/g, '').trim();
      for (const t of tags) if (words) out.push({ t: +t[1] * 60 + +t[2], text: words });
    }
    out.sort((a, b) => a.t - b.t);
    // 同一時間的第二句中文，是上一句的翻譯（動態歌詞的通用寫法）
    return out.filter((l, i) => {
      const a = out[i - 1];
      if (!a || a.t !== l.t || a.zh || HAN.test(a.text) || !HAN.test(l.text)) return true;
      a.zh = l.text; return false;
    });
  }

  /* ---------- 畫面 ---------- */
  const CSS = `
    *{box-sizing:border-box}
    .box{position:fixed;right:20px;bottom:92px;width:min(400px,calc(100vw - 40px));height:min(460px,calc(100vh - 120px));z-index:9999;display:flex;flex-direction:column;background:#1a2fb8;color:#fff;border-radius:10px;overflow:hidden;font:16px/1.45 "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;box-shadow:0 10px 36px #0009}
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
    .row small{display:block;font-size:16px;font-weight:400;color:#aab6ff}.row.now small{color:#fff;font-size:18px}
    .row.pin{box-shadow:inset 4px 0 #ffe14d}
    .list.empty{display:grid;place-items:center;text-align:center;padding:0 24px;font-size:20px;color:#cdd5ff}
    .ctl{flex:none;display:flex;justify-content:center;align-items:center;gap:20px;padding:0 16px 8px;background:#101d7a}
    .ctl button{width:44px;height:44px;padding:0;border:0;border-radius:50%;display:grid;place-items:center}
    .ctl button:hover{background:#2c40c4}.ctl svg{width:26px;height:26px;fill:#fff}
    .ctl .go{background:#ffe14d}.ctl .go:hover{background:#fff}.ctl .go svg{fill:#14195a}
    .box.small .ctl{padding-top:4px}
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
  const slow = el('button', '', '這句慢 0.5'), fast = el('button', '', '這句快 0.5');
  const tr = el('button'), redo = el('button'), undo = el('button', '', '換回舊版');
  /* ---------- 上一首、播放／暫停、下一首 ---------- */
  const SHAPE = { prev: 'M6 5h2.5v14H6zM19 5v14L9.5 12z', next: 'M15.5 5H18v14h-2.5zM5 5v14l9.5-7z', play: 'M7 4.5v15L19.5 12z', pause: 'M6.5 5h4v14h-4zM13.5 5h4v14h-4z' };
  const icon = (b, k, label) => {
    if (b.dataset.k === k) return;
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', SHAPE[k]); s.append(p);
    b.replaceChildren(s); b.dataset.k = k; b.title = label; b.setAttribute('aria-label', label);
  };
  const ctl = el('div', 'ctl'), prev = el('button'), go = el('button', 'go'), next = el('button');
  icon(prev, 'prev', '上一首'); icon(go, 'play', '播放'); icon(next, 'next', '下一首'); ctl.append(prev, go, next);
  function press(old, word, key) { // 按 YouTube Music 自己的按鈕；它常改版，找不到就用它的快速鍵
    const b = document.querySelector(old) || [...document.querySelectorAll('ytmusic-miniplayer button, ytmusic-player-bar button')].find(x => !x.disabled && word.test(x.getAttribute('aria-label') || ''));
    if (b) return b.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code: `Key${key}`, keyCode: key.charCodeAt(0), shiftKey: true, bubbles: true, composed: true }));
  }
  prev.onclick = () => press('.ytmusicPlayerControlsPreviousButton button, ytmusic-player-bar .previous-button', /^(上一[個首曲]|previous)/i, 'P');
  next.onclick = () => press('.ytmusicPlayerControlsNextButton button, ytmusic-player-bar .next-button', /^(下一[個首曲]|next)/i, 'N');
  go.onclick = () => { const v = video(); if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); };
  head.append(name, mini, back, top); tune.append(info, slow, fast, tr, redo, undo, sw, bak); box.append(head, list, tune, ctl); root.append(box);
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
  // 只調一句：剛按過的那句會鎖住 6 秒，連按都算在同一句；沒鎖住時就是正在唱的那句
  let pin = -1, pinAt = 0, pinSum = 0;
  function move(d) {
    if (!rows.length || !id || !['file', 'auto'].includes(source)) return;
    if (pin < 0 || Date.now() - pinAt > 6000) { pin = Math.max(0, now); pinSum = 0; }
    pinAt = Date.now();
    const l = lines[pin], lo = pin ? lines[pin - 1].t + 0.1 : 0, hi = pin + 1 < lines.length ? lines[pin + 1].t - 0.1 : Infinity;
    const to = Math.round(Math.max(lo, Math.min(hi, l.t + d)) * 100) / 100, did = Math.round((to - l.t) * 100) / 100;
    l.t = to; pinSum = Math.round((pinSum + did) * 100) / 100;
    rows.forEach((x, i) => x.classList.toggle('pin', i === pin)); setTimeout(() => { if (Date.now() - pinAt >= 5900) rows.forEach(x => x.classList.remove('pin')); }, 6000);
    now = -2;
    if (!did) return hint('已經貼到前後句，不能再移了');
    save(); hint(`「${l.text.slice(0, 14)}${l.text.length > 14 ? '…' : ''}」${pinSum ? `${pinSum > 0 ? '慢' : '快'}了 ${Math.abs(pinSum)} 秒` : '回到原位'}`, true);
  }
  slow.onclick = () => move(0.5); fast.onclick = () => move(-0.5);
  let hintAt = 0;
  function hint(t, saved) { // 下方短暫提示
    hintAt = Date.now(); info.hidden = false;
    info.textContent = saved ? `${t}，${granted ? '已存檔' : '已存在這台 Chrome'}` : t;
    setTimeout(() => { if (Date.now() - hintAt >= 5900) tuneText(); }, 6000);
  }
  function tuneText() {
    const have = rows.length && ['file', 'auto'].includes(source);
    slow.disabled = fast.disabled = !have; redo.disabled = !(have || redoing()); undo.disabled = !(have && olds.has(id));
    redo.textContent = redoing() ? '取消重寫' : Date.now() - sure < 4000 ? '確定？再按一次' : '刪除重寫';
    tr.textContent = `中文翻譯：${zh ? '開' : '關'}`; sw.textContent = `自動寫詞：${auto ? '開' : '關'}`;
    if (Date.now() - hintAt < 5900) return;
    info.textContent = rows.length && note ? note : '';
    info.hidden = !info.textContent;
  }

  /* ---------- 改過的歌詞馬上存 ---------- */
  // 先記在 Chrome（over 表示要蓋過資料夾裡的檔案），再寫進「歌詞」資料夾
  let fileName = '', lang = null;
  async function save(more) {
    if (!id || !lines.length) return;
    const k = `auto:${id}`, plain = lines.map(l => ({ t: l.t, text: l.text, ...(l.zh ? { zh: l.zh } : {}) }));
    raw = JSON.stringify(plain);
    await chrome.storage.local.set({ [k]: { title, artist: artist(), lang, lines: plain, at: Date.now(), over: true, name: fileName, base: copied, ...more } });
    clearTimeout(save.timer); save.timer = setTimeout(backup, 300);
    if (dir && !granted && navigator.userActivation?.isActive) { granted = await allowed(true); showBak(); }
  }

  /* ---------- 刪除重寫 ---------- */
  // 舊檔等新的寫好才蓋掉，中途反悔可以取消
  let sure = 0, again = null; // again：正在重寫的影片編號
  const olds = new Map();
  const redoing = () => !!id && again === id;
  redo.onclick = async () => {
    if (redoing()) {
      const k = `auto:${id}`, e = (await chrome.storage.local.get(k))[k];
      kill('off'); again = null; note = ''; rows = []; raw = null;
      if (e?.old) await chrome.storage.local.set({ [k]: e.old }); else await chrome.storage.local.remove(k);
      source = null; return look();
    }
    if (Date.now() - sure > 4000) { sure = Date.now(); tuneText(); setTimeout(tuneText, 4100); return; }
    sure = 0;
    const k = `auto:${id}`, e = (await chrome.storage.local.get(k))[k];
    const old = { title, artist: artist(), lang, lines: lines.map(l => ({ ...l })), at: Date.now(), filed: source === 'file' || !!e?.filed, over: !!e?.over, name: fileName, base: copied };
    await chrome.storage.local.set({ [k]: { title, lines: [], redo: true, n: (e?.n || 0) + 1, old, at: Date.now() } });
    olds.delete(id); again = id; source = 'none'; tries = 0; raw = null; note = ''; draw([]);
    rec = null; seek(0); video()?.play().catch(() => {}); say('重寫中，會從頭播一次');
  };
  undo.onclick = async () => { // 重寫的結果比較差時，換回原來那份
    const o = olds.get(id); if (!o) return;
    olds.set(id, { lines: lines.map(l => ({ ...l })), lang }); lang = o.lang; draw(o.lines, true); await save(); hint('已換成另一份', true);
  };

  /* ---------- 中文翻譯：Chrome 內建，在這台電腦上翻 ---------- */
  const makers = {}, known = new Map();
  tr.onclick = () => { zh = !zh; put({ zh }); draw(lines, true); if (zh) translate(); };
  const foreign = l => !l.zh && /\p{L}/u.test(l.text) && (/[\u3040-\u30ff]/.test(l.text) || !HAN.test(l.text));
  async function fill(ls, tell) { // 幫一份歌詞補上中文
    const T = window.Translator || pip?.Translator;
    if (!T) throw new Error('no translator');
    const all = ls.map(l => l.text).join(''), from = /[\u3040-\u30ff]/.test(all) ? 'ja' : /\p{Script=Hangul}/u.test(all) ? 'ko' : 'en';
    const o = { sourceLanguage: from, targetLanguage: 'zh-Hant' };
    if (!makers[from]) { if (await T.availability(o) !== 'available') tell?.('第一次使用，正在準備翻譯…'); makers[from] = await T.create(o); }
    for (const l of ls) if (foreign(l)) { if (!known.has(l.text)) known.set(l.text, (await makers[from].translate(l.text)).trim()); }
    for (const l of ls) if (foreign(l) && known.has(l.text)) l.zh = known.get(l.text);
  }
  async function translate() {
    if (!zh || !id || !['file', 'auto'].includes(source) || translate.busy || !lines.some(foreign)) return;
    const v = id, ls = lines.map(l => ({ ...l }));
    translate.busy = true;
    try {
      await fill(ls, hint);
      if (v === id && zh && ls.length === lines.length) { lines.forEach((l, i) => { if (ls[i].zh) l.zh = ls[i].zh; }); draw(lines, true); await save(); hint('翻譯好了', true); }
    } catch (e) {
      console.warn('翻譯失敗', e);
      hint(e.name === 'NotAllowedError' ? '請在 YouTube Music 網頁上，把中文翻譯關掉再開一次' : '翻譯失敗，下次播再試');
    }
    translate.busy = false;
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
    lines = next || []; now = -2; pin = -1;
    rows = lines.map(l => { const b = el('button', 'row', l.text); if (zh && l.zh) b.append(el('small', '', l.zh)); b.onclick = () => seek(l.t); return b; });
    list.classList.toggle('empty', !rows.length);
    list.replaceChildren(...(rows.length ? rows : [el('span', '', note || '無歌詞')]));
    list.scrollTop = keep ? top0 : 0;
    heading(); tuneText();
  }
  // 順序：資料夾裡同名的 .lrc → 助手自己寫好的 → 沒有
  let source = null; // null 還沒查完、'file'、'auto'、'none'
  async function look() {
    const t = title, v = id;
    if (!t) return;
    let r, mine;
    try {
      r = await chrome.runtime.sendMessage({ type: 'lrc', id: v, title: t, artist: artist() });
      mine = v && (await chrome.storage.local.get(`auto:${v}`))[`auto:${v}`];
    } catch { return gone(); }
    if (t !== title || v !== id || !r) return;
    if (mine && mine.title !== t) mine = null; // 換歌瞬間編號可能還是上一首的
    if (mine?.redo) { if (again !== v) { again = v; tuneText(); } source = 'none'; tries = 0; return; } // 等重寫，先不拿舊檔
    const g = r.files.find(x => belongs(x.text, v)); copied = view && g ? g.text : '';
    // 副本要等 Mac 開著才更新；這台改過、副本還是舊的，就用這台的
    const f = mine?.over || (view && g && mine?.lines?.length && mine.base === g.text) ? null : g, file = f ? parseLrc(f.text) : [];
    let use = file.length ? file : mine?.lines || [];
    fileName = f?.name || mine?.name || ''; lang = mine?.lang || null;
    source = file.length ? 'file' : use.length ? 'auto' : 'none';
    tries = mine?.tries || 0;
    const sig = JSON.stringify(use);
    if (sig === raw || (!use.length && rows.length)) return translate(); // 正在寫的半成品不要清掉
    raw = sig; if (use.length) note = '';
    const s = shift[t]; // 舊版「整首一起調」的秒數，併進每一句
    if (s && use.length) use = use.map(l => ({ ...l, t: Math.max(0, Math.round((l.t + s) * 100) / 100) }));
    draw(use);
    if (s && use.length) { delete shift[t]; put({ shift }); await save(); }
    translate();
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
  function showBak() { if (lost) return; bak.hidden = (view && !write) || granted || !!pip || !window.showDirectoryPicker; }
  let lost = false;
  const gone = () => { // 助手在別的分頁更新後，這一頁就連不上了
    if (lost || chrome.runtime?.id) return;
    lost = true; bak.hidden = false; bak.textContent = '助手已更新，按這裡重新整理'; if (!rows.length) say('助手已更新，請重新整理');
  };
  bak.onclick = async () => {
    if (lost) return location.reload();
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
  const lrc = (e, v, old) => { // 覆寫時保留原檔的檔頭
    const head = old ? old.replace(/^\ufeff/, '').split(/\r?\n/).filter(x => x.trim() && !/\[\d+:\d+(?:\.\d+)?\]/.test(x)) : [`[ti:${e.title}]`, ...(e.artist ? [`[ar:${e.artist}]`] : []), `[yt:${v}]`];
    return '\ufeff' + [...head, ...e.lines.flatMap(l => [stamp(l.t) + l.text, ...(l.zh ? [stamp(l.t) + l.zh] : [])])].join('\n');
  };
  async function backup() {
    if (saving) { saving = 'more'; return; }
    if (!(granted = await allowed())) return showBak();
    saving = true;
    let n = 0;
    try {
      for (const [k, e] of Object.entries(await chrome.storage.local.get())) {
        if (!k.startsWith('auto:') || !e.lines?.length || (e.filed && !e.over)) continue;
        const v = k.slice(5);
        let name = !view && e.name || `${clean(e.title)}.lrc`, old = null;
        if (view && e.artist) { // 副本沒有原檔名：同歌手的「歌名 - 歌手」優先
          const two = `${clean(`${e.title} - ${e.artist}`)}.lrc`; old = await exists(two);
          if (old) name = two;
        }
        old ??= await exists(name);
        if ((view || !e.name) && old && tag(old, 'yt') !== v && e.artist && tag(old, 'ar') && norm(tag(old, 'ar')) !== norm(e.artist)) { name = `${clean(`${e.title} - ${e.artist}`)}.lrc`; old = await exists(name); }
        if (!old || e.over) { // 沒有動過的歌，已經有檔案就不覆寫
          const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
          await w.write(lrc(e, v, old)); await w.close(); if (!old) n++;
        }
        const cur = (await chrome.storage.local.get(k))[k];
        if (cur?.at === e.at) await chrome.storage.local.set({ [k]: { ...e, filed: true, over: false } }); // 寫檔期間又改了，留給下一輪
      }
    } catch (x) { console.warn('歌詞存檔失敗', x); if (rows.length) hint('存檔失敗，稍後會再試'); }
    const more = saving === 'more'; saving = false; showBak();
    if (more) return backup();
    upload();
    if (n && rows.length && !note) hint(`已存進歌詞資料夾 ${n} 首`);
  }

  /* ---------- 傳一份給手機 ---------- */
  // 以「歌詞」資料夾為準：新增、改過、刪掉的都同步到副本；只有一個分頁在傳
  async function upload() {
    if (!granted || upload.busy || upload.off) return;
    upload.busy = true;
    try {
      await navigator.locks.request('lyric-upload', { ifAvailable: true }, async lock => {
        if (!lock) return;
        const { sent = {} } = await chrome.storage.local.get('sent'), seen = new Set(), items = [], mark = {};
        for await (const [n, h] of dir.entries()) {
          if (h.kind !== 'file' || !/\.lrc$/i.test(n)) continue;
          seen.add(n);
          const f = await h.getFile();
          if (sent[n]?.m === f.lastModified) continue;
          const x = await f.text(), v = tag(x, 'yt'), name = n.replace(/\.lrc$/i, '');
          if (!parseLrc(x).length) continue;
          items.push({ id: v || `f:${name}`, title: tag(x, 'ti') || name, artist: tag(x, 'ar') || '', lrc: x.replace(/^\ufeff/, '') });
          mark[n] = { m: f.lastModified, id: v || `f:${name}` };
          if (items.length >= 40) break;
        }
        const live = new Set(Object.entries({ ...sent, ...mark }).filter(([n]) => seen.has(n)).map(([, s]) => s.id));
        const gone = seen.size && items.length < 40 ? Object.keys(sent).filter(n => !seen.has(n)) : [];
        for (const n of gone) if (!live.has(sent[n].id)) items.push({ id: sent[n].id, title: '', del: true });
        const fps = Object.entries(await chrome.storage.local.get()).filter(([k, v]) => k.startsWith('fp:') && !v.sent && live.has(k.slice(3))).slice(0, 20);
        if (!items.length) { // 歌詞都傳完了，再補指紋
          if (!fps.length) return;
          const r = await chrome.runtime.sendMessage({ type: 'cloud', op: 'fp', items: fps.map(([k, v]) => ({ id: k.slice(3), fp: v.fp })) });
          if (r?.off) { upload.off = true; return; }
          for (const [k, v] of fps) if (r?.have?.includes(k.slice(3))) await chrome.storage.local.set({ [k]: { ...v, sent: true } });
          return;
        }
        const r = await chrome.runtime.sendMessage({ type: 'cloud', items });
        if (r?.off) { upload.off = true; return; }
        if (!r?.ok) return console.warn('傳到手機副本失敗', r?.error);
        for (const n of gone) delete sent[n];
        await chrome.storage.local.set({ sent: { ...sent, ...mark } });
        if (fps.length || Object.keys(mark).length >= 40) setTimeout(upload, 1000);
      });
    } catch (e) { console.warn('傳到手機副本失敗', e); }
    upload.busy = false;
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
  function seek(t) { const v = video(); if (v) { v.currentTime = Math.max(0, t + gap); touched = 0; } }

  /* ---------- 自動寫詞：把正在播的聲音交給本機引擎 ---------- */
  // 只收「從頭播到尾」的歌；中途快轉、變速就放棄這次，下次從頭播再寫
  let port = null, rec = null, pumpOf = null, lastData = 0;
  const jobs = new Map(); // 寫詞工作 → 歌曲
  const mine = r => r && r.id === id && r.title === title;
  const want = () => auto || redoing();
  const post = m => { try { port?.postMessage(m); } catch { port = null; } };

  async function connect() {
    if (port) return true;
    const r = await chrome.runtime.sendMessage({ type: 'engine' }).catch(() => null);
    if (!r?.ok) return false;
    port ??= chrome.runtime.connect({ name: 'lyric' });
    port.onDisconnect.addListener(() => { port = null; for (const x of jobs.values()) x.dead = true; jobs.clear(); });
    port.onMessage.addListener(async m => {
      if (m.type === 'model') { if (rec && mine(rec) && !rows.length) say(`第一次使用，準備辨識模型 ${Math.round(m.got / m.total * 100)}%`); return; }
      const j = jobs.get(m.job); if (!j) return;
      if (m.type === 'lines' && mine(j) && source === 'none') { note = '正在寫詞，第一次會比歌聲慢'; draw(m.lines, true); }
      if (m.type === 'done') {
        jobs.delete(m.job);
        const has = m.lines.length > 0, old = j.old;
        if (has && zh) try { await fill(m.lines); } catch (e) { console.warn('翻譯失敗', e); }
        if (again === j.id) again = null;
        if (old) { // 重寫：有寫出來才蓋掉舊的
          put({ [`auto:${j.id}`]: has ? { title: j.title, artist: j.artist, lines: m.lines, lang: m.lang, at: Date.now(), over: true, name: old.name, base: old.base, n: j.n } : old });
          if (has) olds.set(j.id, old);
        } else put({ [`auto:${j.id}`]: has ? { title: j.title, artist: j.artist, lines: m.lines, lang: m.lang, at: Date.now() } : { title: j.title, lines: [], tries: j.tries + 1, at: Date.now() } });
        if (has) setTimeout(backup, 500);
        if (mine(j) && source === 'none') {
          note = '';
          if (has) { source = 'auto'; lang = m.lang; fileName = old?.name || ''; raw = JSON.stringify(m.lines); draw(m.lines, true); if (old) hint(`重寫完成：原本 ${old.lines.length} 句，現在 ${m.lines.length} 句`); translate(); }
          else if (old) { source = null; raw = null; look(); hint('這次沒聽到歌詞，保留原來的'); }
          else say('這首沒聽到歌詞');
        }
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
  /* ---------- 聲音指紋：給 iPhone App 認歌用 ---------- */
  // 每首聽過一次就好；從哪裡開始聽都可以，聽滿七成才留。只存特徵點，不存聲音
  let have = null, mark = null; // have：已經有指紋的歌
  const needFp = () => !!have && !upload.off && !!id && !have.has(id);
  function sense(rate, pcm, t) { // t：這一塊結尾的歌曲秒數
    const from = t - pcm.length / rate;
    if (mark && (mark.rate !== rate || from < mark.t - 0.6)) { const m = mark; mark = null; keepFp(m); } // 往回跳＝換歌或重播
    mark ??= { rate, id: null, dur: 0, heard: 0, out: [], since: from, t: from };
    if (!mark.p || from > mark.t + 0.6) { mark.d = new LyricFP.Down(rate); mark.p = new LyricFP.Peaks(); mark.base = Math.round(from * LyricFP.SR / LyricFP.HOP); } // 往前跳就換一段接著收
    mark.t = t;
    // 開頭幾秒歌名和編號可能還是上一首的，穩定後才認
    if (t - mark.since > 4) {
      if (!mark.id) { if (!needFp()) return; mark.id = id; } else if (mark.id !== id) { const m = mark; mark = null; return keepFp(m); }
      mark.dur = length() || mark.dur;
    }
    const n = mark.p.out.length;
    mark.p.push(mark.d.push(Float32Array.from(pcm, x => x / 32768)));
    for (const [k, f] of mark.p.out.slice(n)) mark.out.push([k + mark.base, f]);
    mark.heard += pcm.length / rate;
    if (mark.dur && t > mark.dur - 3) { const m = mark; mark = null; keepFp(m); }
  }
  async function keepFp(m) {
    if (!m.id || !m.dur || m.heard < m.dur * 0.7 || m.dur > 900 || have.has(m.id)) return;
    have.add(m.id);
    const a = m.out.filter(([k]) => k >= 0 && k < 65536).sort((x, y) => x[0] - y[0]);
    await chrome.storage.local.set({ [`fp:${m.id}`]: { fp: LyricFP.pack(a.slice(0, 9000)), sent: false } });
    upload();
  }

  async function decide() { // 歌名和編號穩定、確定沒有歌詞，才開始寫；之前的聲音先留著，不會漏前奏
    const r = rec;
    if (!r) return;
    if (r.id === undefined) {
      if (r.late) { if (source === 'none' && want() && !rows.length && note === '') say('從頭播一次，就會自動寫詞'); return; }
      if (Date.now() - r.born < 1500 || !id || source === null) return;
      Object.assign(r, { id, title, artist: artist() });
    }
    if (!mine(r) && r.dead && r.t < 5 && id && source !== null) { rec = null; return; } // 開頭幾秒就切歌，新歌重新來過
    if (!mine(r) && r.t < 20 && !r.dead && id && source !== null) Object.assign(r, { id, title, artist: artist() }); // 開頭歌名、編號更新得慢，跟上就好
    if (!mine(r)) { if (r.t < (r.dur || 0) * 0.9) kill(''); return; } // 歌名換了但聲音還在播前一首的尾巴，留著
    r.dur = length() || r.dur;
    if (source === 'none' && want() && !rows.length && !note && (r.why || r.job)) say(r.why || '正在寫詞…');
    if (r.dead || r.job || r.asking) return;
    if (!want() || source !== 'none' || tries >= 2 || jobs.size >= 3 || (r.dur && (r.dur < 40 || r.dur > 900))) {
      if (r.hold.length > 60) r.hold = []; // 不需要寫，別佔記憶體
      if (r.hold.length === 0 || source !== 'none' || !want()) { r.dead = true; r.hold = []; }
      if (source === 'none' && want() && jobs.size >= 3) say('前面的歌還在寫，這首下次再寫');
      return;
    }
    r.asking = true;
    const up = await connect(), v = r.id, e = redoing() ? (await chrome.storage.local.get(`auto:${v}`))[`auto:${v}`] : null;
    r.asking = false;
    if (!up || r.dead) return;
    r.old = e?.redo ? e.old || { lines: [] } : null; r.tries = tries;
    r.job = `${v}-${Date.now()}`; jobs.set(r.job, r);
    post({ cmd: 'begin', job: r.job, ...(r.old ? { redo: e.n || 1, old: r.old.lines } : {}) }); r.n = e?.n;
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
          if (n === buf.length) { const t = clock(); if (t != null) { if (want()) feed(rate, buf.slice(), t); if (have) sense(rate, buf, t); } n = 0; }
        }
      }
    } catch { /* 音軌斷掉，下面會重接 */ }
    track.stop(); if (pumpOf === me) pumpOf = null;
  }
  function watch() { // 換歌時音軌可能悄悄斷掉，播放中 1 秒沒資料就重接
    const v = video();
    if (!want() && !needFp()) { if (pumpOf?.rd) { pumpOf.rd.cancel().catch(() => {}); pumpOf = null; } return; }
    if (!v || v.paused) { if (rec?.job && rec.dur && rec.t >= rec.dur - 2) close(); return; }
    if (pumpOf === 'blocked') return;
    if (!pumpOf || pumpOf.v !== v || Date.now() - lastData > 1000) { pumpOf?.rd?.cancel().catch(() => {}); pumpOf = null; pump(v); }
    if (want()) decide();
  }

  function tick() {
    const p = playing();
    if (p.title !== title || p.id !== id) {
      ({ title, id } = p); host.style.display = title ? '' : 'none';
      source = null; raw = null; note = ''; tries = 0; again = null; hintAt = 0; sure = 0; draw([]); look();
    }
    const off = video()?.paused !== false; icon(go, off ? 'play' : 'pause', off ? '播放' : '暫停');
    if (!rows.length) return;
    const c = clock(); if (c == null) return;
    const t = c + 0.15;
    let k = -1;
    while (k + 1 < lines.length && lines[k + 1].t <= t) k++;
    if (k === now) return;
    rows.forEach((r, i) => r.classList.toggle('now', i === k)); now = k; heading();
    if (Date.now() - touched > 4000 && !(small && !pip)) {
      const r = rows[Math.max(0, k)];
      list.scrollTo({ top: r.offsetTop - list.offsetTop - list.clientHeight / 2 + r.offsetHeight / 2, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  const s = await chrome.storage.local.get(['shift', 'small', 'auto', 'zh']);
  shift = s.shift || {}; small = !!s.small; auto = (!view || write) && s.auto !== false; sw.hidden = redo.hidden = view && !write; upload.off = view; zh = view ? s.zh !== false : !!s.zh;
  try { dir = await idb('readonly', s => s.get('dir')) || null; } catch {}
  granted = await allowed(); backup();
  have = new Set(Object.keys(await chrome.storage.local.get()).filter(k => k.startsWith('fp:')).map(k => k.slice(3)));
  layout(); setInterval(tick, 150); setInterval(look, 5000); setInterval(watch, 300); setInterval(upload, 60000);
})();
