# 聽歌寫詞
- 純靜態網頁（GitHub Pages），無後端。Whisper 在瀏覽器內執行，不下載也不儲存 YouTube 聲音。
- 改版要更新 `APP_VERSION`，並把 index.html 與 app.js 裡所有 `?v=` 一起加一，否則手機會用到舊檔。純邏輯放 `lib.js`，改後跑 `npm test`。
- transformers.js 固定 3.8.1：v4 早期版有時間戳合併成一段的回報，升級前先驗證。不支援自動判斷語言與粵語。
- 禁止直接 push main；一律 `claude/` 分支＋PR。對話端在 CI 通過後可合併；本機與雲端 Code 不得合併。
- 登入、密碼、權限、金鑰、刪除資料類改動，合併前先問 Boss。
- 出問題用 revert PR，不 force push、不改寫歷史。
- `../lyric-extension/`（Mac 上在 ~/vibe-coding/lyric-extension）：music.js 顯示歌詞並收 YouTube Music 播放中的聲音，background.js 讀 lyrics/（捷徑，指向 OneDrive「歌詞」），offscreen.* 把聲音轉給本站的 engine.html。改它要加 manifest 版本，重新整理 YouTube Music 會自動更新。
- 辨識邏輯都在 engine.js／worker.js／lib.js，改這裡不用動擴充功能；要一起加 `?v=`。
- 歌詞內容不得放進 repo。
