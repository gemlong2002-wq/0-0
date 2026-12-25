// 只在「聽歌寫詞」網頁裡的 YouTube 播放器中運作；其他網站一律不動。
// 播放時把聲音交給上層網頁辨識，不下載、不存檔、不上傳。
(() => {
  const HOME = 'https://gemlong2002-wq.github.io';
  if (window === window.top || window.parent !== window.top || location.ancestorOrigins?.[0] !== HOME) return;

  const send = (m, move) => window.parent.postMessage({ lyric: 1, ...m }, HOME, move || []);
  let on = false, track = null, reader = null, watched = null;

  const inAd = () => !!document.querySelector('.html5-video-player.ad-showing');

  function release() {
    reader?.cancel().catch(() => {}); track?.stop();
    reader = track = null;
  }

  function attach() {
    const v = document.querySelector('video');
    if (!on || !v) return;
    if (v !== watched) { // 換影片或廣告切換時，聲音軌會換掉，重新接上
      watched = v;
      for (const e of ['playing', 'loadeddata']) v.addEventListener(e, attach);
    }
    if (track?.readyState === 'live') return;
    release();
    let t;
    try { t = v.captureStream().getAudioTracks()[0]; }
    catch { on = false; return send({ type: 'error', why: 'protected' }); } // 受保護的影片不處理
    if (!t) return;
    track = t;
    t.addEventListener('ended', () => { if (track === t) { release(); setTimeout(attach, 50); } });
    pump(v, new MediaStreamTrackProcessor({ track: t }).readable.getReader());
  }

  async function pump(v, r) {
    reader = r;
    try {
      while (on && reader === r) {
        const { value: a, done } = await r.read();
        if (done) break;
        const n = a.numberOfFrames, mono = new Float32Array(n), one = new Float32Array(n);
        for (let c = 0; c < a.numberOfChannels; c++) {
          a.copyTo(one, { planeIndex: c, format: 'f32-planar' });
          for (let i = 0; i < n; i++) mono[i] += one[i] / a.numberOfChannels;
        }
        const rate = a.sampleRate;
        a.close();
        if (!v.paused && !inAd()) send({ type: 'audio', rate, t: v.currentTime, data: mono }, [mono.buffer]);
      }
    } catch { /* 聲音軌結束，attach 會重接 */ }
    if (on && reader === r) { release(); setTimeout(attach, 50); }
  }

  addEventListener('message', e => {
    if (e.source !== window.parent || e.origin !== HOME || e.data?.lyric !== 1) return;
    if (e.data.cmd === 'ping') send({ type: 'hello', version: '1.0' });
    if (e.data.cmd === 'start') { on = true; attach(); }
    if (e.data.cmd === 'stop') { on = false; release(); }
  });
  setInterval(() => { if (on) attach(); }, 1000);
})();
