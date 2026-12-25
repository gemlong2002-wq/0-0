// 把「聽歌寫詞」網頁存好的歌詞帶給助手，只留在這個瀏覽器裡
(() => {
  let last = null;
  const sync = () => {
    let raw = null;
    try { raw = localStorage.getItem('lyric-listener-v1'); } catch {}
    if (!raw || raw === last) return;
    try { chrome.storage.local.set({ site: JSON.parse(raw) }); last = raw; }
    catch { clearInterval(timer); } // 助手剛更新過，重新整理網頁就會恢復
  };
  const timer = setInterval(sync, 2000);
  sync();
})();
