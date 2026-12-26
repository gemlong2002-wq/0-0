// lyrics 是捷徑，指向 OneDrive 的「歌詞」資料夾；每次都從磁碟重新讀，檔案一放進去就看得到
const read = async path => {
  try { const r = await fetch(chrome.runtime.getURL(path), { cache: 'no-store' }); return r.ok ? await r.text() : null; }
  catch { return null; }
};
// 和「聽歌寫詞」存檔時用同一套檔名規則
const fileName = t => t.replace(/[\\/:*?"<>|]/g, ' ').trim();

async function newer() { // 磁碟上的助手已換新版就自動更新；同一版只試一次，避免一直重來
  try {
    const v = JSON.parse(await read('manifest.json')).version;
    if (v === chrome.runtime.getManifest().version) return false;
    const { tried } = await chrome.storage.local.get('tried');
    if (tried === v) return false;
    await chrome.storage.local.set({ tried: v });
    return true;
  } catch { return false; }
}

let opening = null;
chrome.runtime.onMessage.addListener((m, from, reply) => {
  (async () => {
    if (m.type === 'hello') {
      const up = await newer();
      reply({ up });
      if (up) setTimeout(() => chrome.runtime.reload(), 100);
    } else if (m.type === 'show') { // 小視窗開著時，Mac 點 Chrome 圖示叫不回縮小的主視窗，由這裡叫
      try {
        const w = await chrome.windows.get(from.tab.windowId);
        await chrome.windows.update(w.id, w.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true });
        await chrome.tabs.update(from.tab.id, { active: true });
        reply({ ok: true });
      } catch (e) { reply({ ok: false, message: String(e) }); }
    } else if (m.type === 'engine') {
      opening ??= (async () => { if (!(await chrome.offscreen.hasDocument())) await chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['WORKERS'], justification: '在本機辨識歌詞' }); })();
      try { await opening; reply({ ok: true }); } catch (e) { reply({ ok: false, message: String(e) }); }
      opening = null;
    } else if (m.type === 'cloud') { // 手機用的副本；cloud.json 只放在這台 Mac，不進 repo
      try {
        const c = JSON.parse(await read('cloud.json') || 'null');
        if (!c) return reply({ off: true });
        const r = await fetch(c.url, { method: 'POST', body: JSON.stringify({ k: c.key, op: m.op || 'put', items: m.items }) });
        reply(await r.json());
      } catch (e) { reply({ error: String(e) }); }
    } else if (m.type === 'lrc') {
// 先找「歌名 - 歌手」，再找「歌名」；用哪一個由面板決定
      const names = [m.artist && `${m.title} - ${m.artist}`, m.title].filter(Boolean).map(fileName).filter(Boolean);
      reply({ files: (await Promise.all(names.map(async n => ({ name: `${n}.lrc`, text: await read(`lyrics/${encodeURIComponent(n)}.lrc`) })))).filter(x => x.text) });
    }
  })();
  return true;
});
