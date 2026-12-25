import { RATE, WIN, parseYouTube, fmt, toLrc, toText, rms, isJunk, splitSegment, digest, pushLine, mapTime, fillGaps, Resampler } from './lib.js?v=8';

const APP_VERSION = '2026-12-25 v8';
const $ = id => document.getElementById(id);
$('ver').textContent = APP_VERSION;

const state = { key: null, title: '', lines: [] };
let player = null, playing = false, job = null, toTrad = null;

function say(msg, bad) { $('status').textContent = msg; $('status').className = bad ? 'bad' : ''; }
function bar(f) { $('bar').hidden = f == null; if (f != null) $('bar').firstElementChild.style.width = `${Math.min(100, f * 100)}%`; }

/* ---------- 存檔（只在這個瀏覽器） ---------- */
const STORE = 'lyric-listener-v1';
let mem = {};
try { mem = JSON.parse(localStorage.getItem(STORE)) || {}; } catch {}
function save() {
  if (!state.key) return;
  if (state.lines.length) mem[state.key] = { title: state.title, lines: state.lines, at: Date.now() };
  else delete mem[state.key];
  try { localStorage.setItem(STORE, JSON.stringify(mem)); } catch { say('瀏覽器空間不足，這次的歌詞沒存到，請先複製或存檔。', true); }
  listSaved();
}
function listSaved() {
  const all = Object.entries(mem).sort((a, b) => b[1].at - a[1].at);
  $('saved').hidden = !all.length;
  $('saved').replaceChildren(new Option('已存的歌', ''), ...all.map(([k, v]) => new Option(v.title || k, k)));
}
function open(key, title) {
  state.key = key;
  state.title = mem[key]?.title || title || '';
  state.lines = mem[key]?.lines || [];
  render();
}

/* ---------- 歌詞 ---------- */
// 長句自動換行，不切掉右邊的字
function fit(el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; }
addEventListener('resize', () => document.querySelectorAll('#lines textarea').forEach(fit));
function row(l) {
  const li = document.createElement('li');
  const t = document.createElement('button'); t.className = 't'; t.textContent = fmt(l.t); t.title = '從這句重聽';
  t.onclick = () => { if (player?.seekTo) { player.seekTo(l.t, true); player.playVideo(); } };
  const i = document.createElement('textarea'); i.rows = 1; i.value = l.text; i.setAttribute('aria-label', `${fmt(l.t)} 歌詞`);
  i.oninput = () => { l.text = i.value.replace(/\n/g, ' '); fit(i); save(); };
  i.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const at = state.lines.indexOf(l), cut = i.selectionStart;
    const next = state.lines[at + 1];
    const add = { t: next ? (l.t + next.t) / 2 : l.t + 2, text: l.text.slice(cut).trim() };
    l.text = l.text.slice(0, cut).trim();
    state.lines.splice(at + 1, 0, add);
    save(); render();
    $('lines').children[at + 1].querySelector('textarea').focus();
  };
  const x = document.createElement('button'); x.className = 'x'; x.textContent = '刪除';
  x.onclick = () => { state.lines.splice(state.lines.indexOf(l), 1); li.remove(); save(); $('empty').hidden = !!state.lines.length; };
  li.append(t, i, x);
  return li;
}
function render() {
  $('lines').replaceChildren(...state.lines.map(row));
  $('empty').hidden = !!state.lines.length;
  document.querySelectorAll('#lines textarea').forEach(fit);
}
setInterval(() => {
  if (!player?.getCurrentTime || !state.lines.length) return;
  const now = player.getCurrentTime() + 0.15;
  let k = -1;
  state.lines.forEach((l, i) => { if (l.t <= now) k = i; });
  [...$('lines').children].forEach((li, i) => li.classList.toggle('now', i === k && playing));
}, 200);

/* ---------- 助手（Chrome 擴充功能）：直接拿到播放器的聲音 ---------- */
let helper = false, onHelperAudio = null;
const frame = () => player?.getIframe?.()?.contentWindow;
const tell = cmd => frame()?.postMessage({ lyric: 1, cmd }, 'https://www.youtube.com');
addEventListener('message', e => {
  if (e.origin !== 'https://www.youtube.com' || e.data?.lyric !== 1 || e.source !== frame()) return;
  if (e.data.type === 'hello') helper = true;
  if (e.data.type === 'audio') onHelperAudio?.(e.data);
  if (e.data.type === 'error' && job) { job.blocked = true; finish(); }
});
async function findHelper() {
  helper = false;
  for (let i = 0; i < 10 && !helper; i++) { tell('ping'); await new Promise(r => setTimeout(r, 100)); }
  return helper;
}

/* ---------- YouTube 播放器 ---------- */
let ytReady = null;
const loadYT = () => ytReady ??= new Promise((ok, no) => {
  window.onYouTubeIframeAPIReady = ok;
  const s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => { ytReady = null; no(new Error('連不到 YouTube')); };
  document.head.append(s);
});
async function loadVideo(id) {
  open(id);
  say('載入影片中…');
  try { await loadYT(); } catch (e) { return say(e.message, true); }
  player?.destroy?.(); player = null; playing = false;
  const box = document.createElement('div');
  $('screen').replaceChildren(box);
  new YT.Player(box, {
    videoId: id, width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0 },
    events: {
      onReady: async e => {
        player = e.target;
        state.title = player.getVideoData?.().title || state.title;
        if (!micOnly) $('src').value = 'self';
        const me = player;
        if (!micOnly && await findHelper() && player === me && !job && !state.lines.length) return $('go').click();
        if (player !== me || job) return;
        say(state.lines.length ? '已載入上次的歌詞。' : micOnly ? '影片可以播放，但這個瀏覽器收不到它的聲音。請改用「選音檔」，或用電腦版 Chrome、Edge 開啟。' : '影片好了，按「開始聽寫」。');
      },
      onStateChange: e => {
        playing = e.data === 1;
        if (e.data === 0 && job?.src === 'self') finish();
      },
      onError: () => {
        player = null;
        if (!micOnly) $('src').value = 'tab';
        say(micOnly ? '這支影片不允許在別的網頁播放。' : '這支影片不允許在別的網頁播放。請另開分頁到 YouTube，再按「開始聽寫」並選那個分頁。', true);
      },
    },
  });
}
$('form').onsubmit = e => {
  e.preventDefault();
  if (job) return say('正在聽寫，請先按停止。', true);
  const id = parseYouTube($('url').value);
  id ? loadVideo(id) : say('看不懂這個網址，請貼 YouTube 影片的網址。', true);
};
// 記住上次選的語言，自動開始時才不會用錯
try { const l = localStorage.getItem('lyric-lang'); if (l && [...$('lang').options].some(o => o.value === l)) $('lang').value = l; } catch {}
$('lang').onchange = () => { try { localStorage.setItem('lyric-lang', $('lang').value); } catch {} };
$('saved').onchange = e => {
  const k = e.target.value; e.target.value = '';
  if (!k) return;
  if (job) return say('正在聽寫，請先按停止。', true);
  if (parseYouTube(k)) { $('url').value = `https://youtu.be/${k}`; loadVideo(k); } else open(k);
};

/* ---------- 音檔 ---------- */
$('pick').onclick = () => $('file').click();
let fileAudio = null; // 已解碼成 16 kHz 單聲道
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (job) return say('正在聽寫，請先按停止。', true);
  say('讀取音檔中…');
  let buf;
  try { buf = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await f.arrayBuffer()); }
  catch { return say('這個檔案讀不出聲音，請換成 MP3、M4A 或 WAV。', true); }
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels; }
  player?.destroy?.();
  fileAudio = out;
  const el = document.createElement('audio');
  el.controls = true; el.src = URL.createObjectURL(f); el.style.width = '90%';
  el.onplay = () => { playing = true; }; el.onpause = () => { playing = false; };
  $('screen').replaceChildren(el); playing = false;
  player = { seekTo: t => { el.currentTime = t; }, playVideo: () => el.play().catch(() => {}), pauseVideo: () => el.pause(), getCurrentTime: () => el.currentTime,
    destroy: () => { el.pause(); URL.revokeObjectURL(el.src); fileAudio = null; } };
  open(`file-${f.name}-${f.size}`, f.name.replace(/\.[^.]+$/, ''));
  $('src').value = 'file';
  say(state.lines.length ? '已載入上次的歌詞。' : `音檔好了（${fmt(out.length / RATE)}），按「開始聽寫」。`);
};

/* ---------- 辨識引擎 ---------- */
let worker = null, seq = 0;
const waits = new Map();
function ask(msg, transfer) {
  if (!worker) {
    worker = new Worker('worker.js?v=8', { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        bar(data.got / data.total);
        if (job && !job.ready) say(`下載辨識模型 ${Math.round(data.got / 1e6)} / ${Math.round(data.total / 1e6)} MB（只有第一次需要）`);
        return;
      }
      const w = waits.get(data.id); waits.delete(data.id);
      data.type === 'error' ? w?.no(new Error(data.message)) : w?.ok(data);
    };
    worker.onerror = e => {
      e.preventDefault?.();
      waits.forEach(w => w.no(new Error('辨識引擎載入失敗，請檢查網路後再試。')));
      waits.clear(); worker.terminate(); worker = null;
    };
  }
  return new Promise((ok, no) => { const id = ++seq; waits.set(id, { ok, no }); worker.postMessage({ ...msg, id }, transfer || []); });
}
async function hasGPU() { try { return !!(await navigator.gpu?.requestAdapter()); } catch { return false; } }

const loadFail = e => new Error(/memory|alloc/i.test(e.message) ? '記憶體不足，請把辨識模型改成「輕量」再試。' : `辨識模型下載或啟動失敗，請檢查網路後再試。（${e.message.slice(0, 80)}）`);

/* ---------- 收音 ---------- */
async function capture(src) {
  const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  if (src === 'mic') return navigator.mediaDevices.getUserMedia({ audio });
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('這個瀏覽器不能收分頁的聲音。請用電腦版 Chrome 或 Edge，或把聲音來源改成「麥克風」。');
  const opt = { video: { frameRate: 1 }, audio: { ...audio, suppressLocalAudioPlayback: false }, systemAudio: 'include' };
  if (src === 'self') { opt.preferCurrentTab = true; opt.selfBrowserSurface = 'include'; }
  const s = await navigator.mediaDevices.getDisplayMedia(opt);
  if (!s.getAudioTracks().length) {
    s.getTracks().forEach(t => t.stop());
    throw new Error('沒有收到聲音。請再按一次，選分頁並開啟「一併分享分頁音訊」。');
  }
  return s;
}

function slice(j, from, to) {
  const out = new Float32Array(to - from), size = 1600;
  for (let k = Math.floor(from / size); k * size < to; k++) {
    const b = j.blocks[k], a = Math.max(from, k * size), z = Math.min(to, (k + 1) * size);
    out.set(b.subarray(a - k * size, z - k * size), a - from);
  }
  return out;
}

$('go').onclick = async () => {
  if (job) return;
  const src = $('src').value;
  if (src === 'file' && !fileAudio) return say('請先按「選音檔」。', true);
  if (src === 'self' && (!player || fileAudio)) return say('請先貼上 YouTube 網址並載入影片。', true);
  if (state.lines.length && $('go').dataset.sure !== '1') {
    $('go').dataset.sure = '1'; $('go').textContent = '再按一次，重新聽寫';
    return say('這首已經有歌詞，重新聽寫會蓋掉目前內容。', true);
  }
  resetGo();
  const viaHelper = src === 'self' && helper;
  const j = job = { src, blocks: [], samples: 0, marks: [], pos: 0, ended: false, ready: false };
  $('go').hidden = true; $('stop').hidden = false; $('stop').disabled = false;
  ['lang', 'model', 'src'].forEach(i => $(i).disabled = true);
  try {
    if (src !== 'file' && !viaHelper) {
      say(src === 'mic' ? '請允許使用麥克風。' : '請在跳出的視窗選分頁，並開啟分享音訊。');
      j.stream = await capture(src);
      j.stream.getAudioTracks()[0].onended = finish;
      j.ctx = new AudioContext({ sampleRate: RATE });
      await j.ctx.audioWorklet.addModule('recorder.js?v=8');
      if (j.ended) return closeJob(j);
    }

    say('準備辨識模型…'); bar(0);
    if ($('model').value === 'turbo' && !(await hasGPU())) $('model').value = 'small';
    try { await ask({ type: 'load', model: $('model').value }); }
    catch (e) {
      if ($('model').value !== 'turbo') throw loadFail(e);
      $('model').value = 'small'; j.fell = true; bar(0);
      try { await ask({ type: 'load', model: 'small' }); } catch (e2) { throw loadFail(e2); }
    }
    bar(null);
    if (j.ended) return closeJob(j);
    j.ready = true;

    if (src === 'mic' || src === 'tab') { state.key = `rec-${Date.now()}`; state.title = `錄音 ${new Date().toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' })}`; }
    state.lines = []; render();
    j.lang = $('lang').value;
    if (j.lang === 'chinese') await loadTrad();
    if (src === 'file') {
      for (let i = 0; i < fileAudio.length; i += 1600) j.blocks.push(fileAudio.subarray(i, i + 1600));
      j.samples = fileAudio.length; j.marks = [{ a: 0, v: 0 }]; j.ended = true;
      await listen(j);
      return closeJob(j);
    }
    if (viaHelper) {
      let rs = null, t = 0;
      onHelperAudio = m => {
        if (j.ended) return;
        t = m.t;
        if (rs?.from !== m.rate) rs = new Resampler(m.rate, block => {
          j.marks.push({ a: j.samples / RATE, v: Math.max(0, t - block.length / RATE) });
          j.blocks.push(block); j.samples += block.length;
        });
        rs.push(m.data);
      };
      tell('start');
      player.setPlaybackRate?.(1); player.seekTo(0, true); player.playVideo();
      setTimeout(() => { j.nudged = true; }, 5000);
      await listen(j);
      return closeJob(j);
    }
    const node = new AudioWorkletNode(j.ctx, 'tap');
    node.port.onmessage = ({ data }) => {
      if (j.ended || (src === 'self' && !playing)) return;
      j.marks.push({ a: j.samples / RATE, v: src === 'self' ? player.getCurrentTime() - data.length / RATE : j.samples / RATE });
      j.blocks.push(data); j.samples += data.length;
    };
    j.ctx.createMediaStreamSource(j.stream).connect(node);
    await j.ctx.resume();
    if (src === 'self') { player.setPlaybackRate?.(1); player.seekTo(0, true); player.playVideo(); }
    await listen(j);
  } catch (e) {
    const no = e?.name === 'NotAllowedError';
    say(no ? '沒有取得分享或收音權限。請用自己電腦上的 Chrome 或 Edge 開啟，再按一次「開始聽寫」並允許分享。' : `沒辦法繼續：${e.message}`, true);
    j.failed = true;
  }
  closeJob(j);
};

// 把聽到的句子（以錄音秒數計）放進歌詞，依時間排好
function addHeard(j, segs) {
  for (const s of segs) {
    const cjk = /[\u3040-\u30ff\u3400-\u9fff]/.test(s.text);
    for (const p of splitSegment(s, cjk)) {
      const zh = cjk && !/[\u3040-\u30ff]/.test(p.text) && j.lang === 'chinese';
      const text = zh && toTrad ? toTrad(p.text) : p.text;
      if (isJunk(text)) continue;
      const line = { t: mapTime(j.marks, p.start), text };
      const at = state.lines.findIndex(l => l.t > line.t);
      if (at < 0) { if (pushLine(state.lines, line)) $('lines').append(row(line)); }
      else { state.lines.splice(at, 0, line); $('lines').insertBefore(row(line), $('lines').children[at]); }
      $('empty').hidden = true;
    }
  }
  [...$('lines').querySelectorAll('textarea')].forEach(fit);
}
async function hear(j, from, to) { // 單位：秒；太安靜回傳 null
  const win = slice(j, Math.round(from * RATE), Math.min(j.samples, Math.round(to * RATE)));
  if (rms(win) < 0.002) return null;
  if (j.lang === 'auto') {
    j.lang = (await ask({ type: 'detect', audio: win.slice() })).language || 'english';
    if (j.lang === 'chinese') await loadTrad();
  }
  return (await ask({ type: 'run', audio: win, language: j.lang }, [win.buffer])).chunks;
}

async function loadTrad() {
  if (toTrad) return;
  try { toTrad = (await import('https://cdn.jsdelivr.net/npm/opencc-js@1.0.5/dist/esm/cn2t.js')).Converter({ from: 'cn', to: 'tw' }); } catch {}
}
async function listen(j) {
  const heard = [];
  while (!j.cancel) {
    const have = j.samples - j.pos, last = j.ended;
    if (!last && have < WIN * RATE) {
      const sec = Math.floor(j.samples / RATE);
      say(j.src === 'self' && !playing ? (j.nudged && !j.samples ? '請按一下影片的播放鍵，播放後會自動開始聽。' : '影片暫停中，播放後會繼續聽。') : `正在聽 ${fmt(sec)}，約每 30 秒出現一批歌詞`);
      await new Promise(r => setTimeout(r, 250));
      continue;
    }
    if (have < RATE * 0.5) break;
    const n = Math.min(have, WIN * RATE), final = last && n === have, at = j.pos / RATE, sec = n / RATE;
    if (last) say(`聽寫中 ${fmt(at)} / ${fmt(j.samples / RATE)}`);
    const chunks = await hear(j, at, at + sec);
    if (!chunks) { j.pos += n; continue; }
    j.heard = true;
    const { segs, advance } = digest(chunks, sec, final);
    const abs = segs.map(s => ({ ...s, start: at + s.start, end: at + s.end }));
    heard.push(...abs); addHeard(j, abs);
    j.pos += Math.max(RATE, Math.round(advance * RATE));
    save();
  }
  if (j.cancel || !j.heard) return;
  const extra = await fillGaps(heard, j.samples / RATE, (a, b) => hear(j, a, b),
    (i, n) => { say(`重聽可能漏掉的段落 ${i} / ${n}`); return !j.cancel; });
  addHeard(j, extra);
  save();
}

function finish() { if (job) job.ended = true; }
$('stop').onclick = () => { if (job?.ended || job?.src === 'file') job.cancel = true; finish(); $('stop').disabled = !!job?.cancel; player?.pauseVideo?.(); if (job && !job.ready) say('正在停止…'); };

function closeJob(j) {
  if (onHelperAudio) { onHelperAudio = null; tell('stop'); }
  if (j.fell) $('model').value = 'turbo';
  j.stream?.getTracks().forEach(t => t.stop());
  j.ctx?.close();
  job = null; bar(null);
  $('go').hidden = false; $('stop').hidden = true;
  ['lang', 'model', 'src'].forEach(i => $(i).disabled = false);
  if (j.failed) return;
  if (j.blocked) return say('這支影片有保護，不提供聲音，沒辦法聽寫。', true);
  if (!j.ready) return say('已停止。');
  if (state.lines.length) say(`完成，共 ${state.lines.length} 句。${j.fell ? '注意：「準確」模型沒有啟動成功，這次用的是較不準的「一般」模型。' : '請對照歌曲校對一遍。'}`);
  else say(j.heard ? '有收到聲音，但沒聽出歌詞。可以換語言或模型再試。' : '沒有收到聲音。請確認分享時有開啟音訊，且分頁沒有靜音。', true);
}
function resetGo() { delete $('go').dataset.sure; $('go').textContent = '開始聽寫'; }

/* ---------- 匯出 ---------- */
function file(ext, text) {
  if (!state.lines.length) return say('還沒有歌詞可以存。', true);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' }));
  a.download = `${(state.title || '歌詞').replace(/[\\/:*?"<>|]/g, ' ').trim()}.${ext}`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
$('txt').onclick = () => file('txt', toText(state.lines));
$('lrc').onclick = () => file('lrc', toLrc(state.lines));
$('copy').onclick = async () => {
  if (!state.lines.length) return say('還沒有歌詞可以複製。', true);
  try { await navigator.clipboard.writeText(toText(state.lines)); say('已複製歌詞。'); } catch { say('瀏覽器不讓我複製，請改用存文字檔。', true); }
};

listSaved();
// 手機瀏覽器收不到影片的聲音，只留麥克風；大模型在手機上也容易記憶體不足
const PHONE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const SAFARI = /^((?!chrome|chromium|edg|android).)*safari/i.test(navigator.userAgent);
const FIREFOX = /firefox/i.test(navigator.userAgent);
const micOnly = PHONE || SAFARI || FIREFOX || !navigator.mediaDevices?.getDisplayMedia; // 這些瀏覽器分享畫面時不給聲音
if (micOnly) {
  [...$('src').options].forEach(o => { if (o.value === 'self' || o.value === 'tab') o.remove(); });
  say('請按「選音檔」挑一首歌。要直接聽寫 YouTube 影片，請用電腦版 Chrome 或 Edge。');
}
if (PHONE) {
  $('model').querySelector('[value=turbo]').remove();
  $('model').value = 'base';
} else hasGPU().then(g => { if (!g) $('model').value = 'small'; });
