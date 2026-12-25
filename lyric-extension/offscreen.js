// 隱藏頁：在 YouTube Music 和辨識引擎（聽歌寫詞網頁）之間傳話
const SITE = 'https://gemlong2002-wq.github.io';
const frame = document.getElementById('engine'), ports = new Map();
let ready = false, wait = [];
const give = m => ready ? frame.contentWindow.postMessage({ lyric: 1, ...m }, SITE) : wait.push(m);
addEventListener('message', e => {
  if (e.origin !== SITE || e.source !== frame.contentWindow || e.data?.lyric !== 1) return;
  const m = e.data;
  if (m.type === 'ready') { ready = true; wait.forEach(give); wait = []; return; }
  if (m.job) ports.get(m.job)?.postMessage(m);
  else new Set(ports.values()).forEach(p => p.postMessage(m)); // 模型下載進度
  if (m.type === 'done' || m.type === 'fail') ports.delete(m.job);
});
chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'lyric') return;
  port.onMessage.addListener(m => { if (m.cmd === 'begin') ports.set(m.job, port); if (m.cmd === 'drop') ports.delete(m.job); give(m); });
  port.onDisconnect.addListener(() => { for (const [job, p] of ports) if (p === port) { ports.delete(job); give({ cmd: 'drop', job }); } });
});
frame.src = `${SITE}/0-0/lyric/engine.html?t=${Date.now()}`; // 每次都拿最新版
