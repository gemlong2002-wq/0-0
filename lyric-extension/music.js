// 在 YouTube Music 播歌時，顯示「歌詞」資料夾裡同名的動態歌詞
(async () => {
  let up = false;
  try { up = (await chrome.runtime.sendMessage({ type: 'hello' }))?.up; } catch {}
  if (up) return setTimeout(() => location.reload(), 1500); // 助手剛自動更新，重新整理一次即可

  let shift = {}, small = false, pip = null;
  let title = null, raw = null, lines = [], rows = [], now = -1, touched = 0;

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
    header{display:flex;align-items:center;gap:6px;padding:8px 8px 8px 16px;background:#101d7a}
    b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
    .small b.sing{color:#ffe14d;white-space:normal}
    button{font:inherit;font-size:14px;color:#fff;background:none;border:1px solid #4358dc;border-radius:6px;min-height:36px;padding:0 10px;cursor:pointer;white-space:nowrap}
    button:hover{border-color:#cdd5ff}
    button[hidden]{display:none}
    :focus-visible{outline:3px solid #ffe14d;outline-offset:1px}
    .list{flex:1;overflow-y:auto;padding:40% 0;scrollbar-width:thin;scrollbar-color:#4358dc transparent}
    .row{display:block;width:100%;text-align:left;border:0;border-radius:0;white-space:normal;font-size:20px;font-weight:500;color:#aab6ff;padding:9px 16px;min-height:44px;transition:color .2s}
    .row.now{color:#ffe14d;font-weight:700;font-size:23px}
    .list.empty{display:grid;place-items:center;padding:0;font-size:20px;color:#cdd5ff}
    .tune{display:flex;align-items:center;gap:6px;padding:8px 16px;background:#101d7a;font-size:14px;color:#cdd5ff}
    .tune span{flex:1}
    @media(prefers-reduced-motion:reduce){.row{transition:none}}
  `;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const host = el('div'), root = host.attachShadow({ mode: 'open' });
  const css = new CSSStyleSheet(); css.replaceSync(':host{all:initial}' + CSS);
  root.adoptedStyleSheets = [css];
  const box = el('div', 'box'), head = el('header'), name = el('b');
  const mini = el('button'), top = el('button');
  const list = el('div', 'list'), tune = el('div', 'tune'), info = el('span');
  const slow = el('button', '', '歌詞慢 0.5'), fast = el('button', '', '歌詞快 0.5');
  head.append(name, mini, top); tune.append(info, slow, fast); box.append(head, list, tune); root.append(box);
  host.style.display = 'none';
  document.documentElement.append(host);

  const put = o => { try { chrome.storage.local.set(o); } catch {} };
  function layout() {
    box.classList.toggle('small', small && !pip); box.classList.toggle('pip', !!pip);
    mini.hidden = !!pip; mini.textContent = small ? '放大' : '縮小';
    top.textContent = pip ? '回到網頁' : '永遠在最前'; top.hidden = !pip && !window.documentPictureInPicture;
    now = -2; heading();
  }
  function heading() { // 縮小時，標題列改放正在唱的那句
    const line = small && !pip && rows.length && now >= 0 ? lines[now].text : '';
    name.textContent = line || (small && !pip && title && !rows.length ? `${title}（無歌詞）` : title || '');
    name.classList.toggle('sing', !!line);
  }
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
  function tuneText() { const s = shift[title] || 0; info.textContent = s ? `已調${s > 0 ? '慢' : '快'} ${Math.abs(s)} 秒` : '沒對準時可微調'; }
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
  function barTime() {
    const m = text('ytmusic-miniplayer .ytMusicMiniPlayerTimeInfo').match(/^(?:(\d+):)?(\d+):(\d\d)/);
    if (m) return (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3];
    return Number(document.querySelector('ytmusic-player-bar #progress-bar')?.getAttribute('aria-valuenow') ?? NaN);
  }
  function draw(text) {
    raw = text; lines = text ? parseLrc(text) : []; now = -2;
    rows = lines.map(l => { const b = el('button', 'row', l.text); b.onclick = () => seek(l.t); return b; });
    list.classList.toggle('empty', !rows.length);
    list.replaceChildren(...(rows.length ? rows : [el('span', '', '無歌詞')]));
    list.scrollTop = 0;
    slow.disabled = fast.disabled = !rows.length;
    heading(); tuneText();
  }
  async function look() { // 去資料夾找同名檔；檔案後來才放進去或改過，也會自動換上
    const t = title;
    if (!t) return;
    let r;
    try { r = await chrome.runtime.sendMessage({ type: 'lrc', title: t }); } catch { return; }
    if (t === title && r && r.text !== raw) draw(r.text);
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

  function tick() {
    const p = playing().title;
    if (p !== title) { title = p; host.style.display = p ? '' : 'none'; draw(null); look(); }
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

  const s = await chrome.storage.local.get(['shift', 'small']);
  shift = s.shift || {}; small = !!s.small;
  layout(); setInterval(tick, 150); setInterval(look, 5000);
})();
