// 在 YouTube Music 播歌時顯示自己的動態歌詞
(() => {
  const norm = s => (s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  let site = {}, files = {}, shift = {}, hide = false;
  let song = null, lines = [], rows = [], now = -1, touched = 0;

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
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  const css = new CSSStyleSheet();
  css.replaceSync(`
    :host{all:initial}
    *{box-sizing:border-box}
    .box{position:fixed;right:20px;bottom:92px;width:min(400px,calc(100vw - 40px));height:min(460px,calc(100vh - 190px));z-index:9999;display:flex;flex-direction:column;background:#1a2fb8;color:#fff;border-radius:10px;overflow:hidden;font:16px/1.45 "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif;box-shadow:0 10px 36px #0009}
    .box.small{height:auto}.box.small .list,.box.small .tune{display:none}
    header{display:flex;align-items:center;gap:6px;padding:8px 8px 8px 16px;background:#101d7a}
    b{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
    button{font:inherit;font-size:14px;color:#fff;background:none;border:1px solid #4358dc;border-radius:6px;min-height:36px;padding:0 10px;cursor:pointer;white-space:nowrap}
    button:hover{border-color:#cdd5ff}
    :focus-visible{outline:3px solid #ffe14d;outline-offset:1px}
    .list{flex:1;overflow-y:auto;padding:40% 0;scrollbar-width:thin;scrollbar-color:#4358dc transparent}
    .row{display:block;width:100%;text-align:left;border:0;border-radius:0;white-space:normal;font-size:20px;font-weight:500;color:#aab6ff;padding:9px 16px;min-height:44px;transition:color .2s}
    .row.now{color:#ffe14d;font-weight:700;font-size:23px}
    .none{padding:0 16px 24px;margin:0;color:#cdd5ff}
    .tune{display:flex;align-items:center;gap:6px;padding:8px 16px;background:#101d7a;font-size:14px;color:#cdd5ff}
    .tune span{flex:1}
    @media(prefers-reduced-motion:reduce){.row{transition:none}}
  `);
  root.adoptedStyleSheets = [css];
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const box = el('div', 'box'), head = el('header'), name = el('b'), add = el('button', '', '匯入歌詞檔'), fold = el('button');
  const list = el('div', 'list'), tune = el('div', 'tune'), info = el('span');
  const slow = el('button', '', '歌詞慢 0.5'), fast = el('button', '', '歌詞快 0.5');
  const pick = el('input'); pick.type = 'file'; pick.multiple = true; pick.accept = '.lrc'; pick.hidden = true;
  head.append(name, add, fold); tune.append(info, slow, fast); box.append(head, list, tune, pick); root.append(box);
  document.documentElement.append(host);

  const put = o => { try { chrome.storage.local.set(o); } catch {} };
  function folded() { box.classList.toggle('small', hide); fold.textContent = hide ? '打開歌詞' : '收起'; }
  fold.onclick = () => { hide = !hide; put({ hide }); folded(); if (!hide) { now = -1; } };
  add.onclick = () => pick.click();
  pick.onchange = async () => {
    for (const f of pick.files) { const l = parseLrc(await f.text()); if (l.length) files[f.name.replace(/\.lrc$/i, '')] = { title: f.name.replace(/\.lrc$/i, ''), lines: l }; }
    pick.value = ''; put({ files }); song = null;
  };
  const move = d => { if (!song?.key) return; shift[song.key] = Math.round(((shift[song.key] || 0) + d) * 10) / 10; put({ shift }); now = -1; tuneText(); };
  slow.onclick = () => move(0.5); fast.onclick = () => move(-0.5);
  function tuneText() { const s = shift[song?.key] || 0; info.textContent = s ? `已調${s > 0 ? '慢' : '快'} ${Math.abs(s)} 秒` : '沒對準時可微調'; }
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
  function find({ id, title }) {
    const n = norm(title);
    if (id && site[id]?.lines?.length && (!n || !site[id].title || norm(site[id].title) === n)) return { key: id, ...site[id] };
    if (!n) return null;
    for (const [src, all] of [['f', files], ['s', site]])
      for (const [k, v] of Object.entries(all)) if (norm(v.title) === n && v.lines?.length) return { key: src === 'f' ? `file:${k}` : k, ...v };
    return null;
  }
  function show(p) {
    const hit = find(p);
    song = { sig: `${p.id}|${p.title}`, key: hit?.key };
    lines = [...(hit?.lines || [])].sort((a, b) => a.t - b.t); now = -1;
    host.style.display = p.title ? '' : 'none';
    name.textContent = p.title;
    rows = lines.map(l => { const b = el('button', 'row', l.text); b.onclick = () => seek(l.t); return b; });
    list.style.padding = rows.length ? '' : '20px 0';
    list.replaceChildren(...(rows.length ? rows : [el('p', 'none', '這首還沒有歌詞。到「聽歌寫詞」跑過一次就會自動出現，或按「匯入歌詞檔」。')]));
    list.scrollTop = 0;
    slow.disabled = fast.disabled = !rows.length;
    tuneText();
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
  function seek(t) { const v = video(); if (v) { v.currentTime = Math.max(0, t + (shift[song.key] || 0) + gap); touched = 0; } }

  function tick() {
    const p = playing();
    if (!song || song.sig !== `${p.id}|${p.title}`) show(p);
    if (hide || !rows.length) return;
    const c = clock(); if (c == null) return;
    const t = c - (shift[song.key] || 0) + 0.15;
    let k = -1;
    while (k + 1 < lines.length && lines[k + 1].t <= t) k++;
    if (k === now) return;
    rows[now]?.classList.remove('now'); rows[k]?.classList.add('now'); now = k;
    if (Date.now() - touched > 4000) {
      const r = rows[Math.max(0, k)];
      list.scrollTo({ top: r.offsetTop - list.offsetTop - list.clientHeight / 2 + r.offsetHeight / 2, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    }
  }

  chrome.storage.onChanged.addListener(c => { if (c.site) { site = c.site.newValue || {}; song = null; } });
  chrome.storage.local.get(['site', 'files', 'shift', 'hide']).then(s => {
    site = s.site || {}; files = s.files || {}; shift = s.shift || {}; hide = !!s.hide;
    folded(); setInterval(tick, 150);
  });
})();
