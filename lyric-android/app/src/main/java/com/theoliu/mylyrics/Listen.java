package com.theoliu.mylyrics;

import android.content.*;
import android.content.res.Configuration;
import android.media.MediaMetadata;
import android.media.session.*;
import android.os.*;
import android.service.notification.NotificationListenerService;
import java.util.*;

/** 跟著 YouTube Music 的歌名與秒數，把對應的歌詞放進小藍框。 */
public class Listen extends NotificationListenerService {
    static final String YTM = "com.google.android.apps.youtube.music";
    static volatile Listen live;
    String title = "", artist = "", state = "";
    private final Handler h = new Handler(Looper.getMainLooper());
    private MediaController music; private Panel panel; private List<Lrc.Line> lines; private boolean shut; private long asked, paused; private int shown = -9; private boolean new1 = true;
    private final MediaSessionManager.OnActiveSessionsChangedListener ses = this::pick;
    private final MediaController.Callback cb = new MediaController.Callback() {
        public void onMetadataChanged(MediaMetadata m) { song(); }
        public void onPlaybackStateChanged(PlaybackState s) { if (playing()) { shut &= paused == 0; paused = 0; } else { if (paused == 0) paused = SystemClock.elapsedRealtime(); idle(); } run(); }
        public void onSessionDestroyed() { look(); }
    };

    public void onListenerConnected() {
        live = this; if (panel == null) { panel = new Panel(this, this::key, () -> music == null ? 0 : pos() + 120); }
        MediaSessionManager m = getSystemService(MediaSessionManager.class); ComponentName me = new ComponentName(this, Listen.class);
        m.removeOnActiveSessionsChangedListener(ses); m.addOnActiveSessionsChangedListener(ses, me, h);
        look(); pull(); idle();
    }
    // 沒在播才更新，免得聽到一半歌詞不見
    private final Runnable upd = () -> { if (!playing()) Update.quiet(this); again3(); };
    private void again3() { if (live != null) h.postDelayed(this.upd, 3 * 3600000L); } // 一直沒放歌也會定時看一下
    private void idle() { h.removeCallbacks(upd); if (live != null) h.postDelayed(upd, 5000); }
    private void look() { try { pick(getSystemService(MediaSessionManager.class).getActiveSessions(new ComponentName(this, Listen.class))); } catch (SecurityException e) { pick(null); } }
    public void onListenerDisconnected() { end(); }
    public void onDestroy() { end(); unregisterReceiver(scr); super.onDestroy(); }
    private void end() { live = null; getSystemService(MediaSessionManager.class).removeOnActiveSessionsChangedListener(ses); pick(null); }
    public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (panel != null) { panel.place(); h.postDelayed(() -> { if (panel != null) panel.place(); }, 600); } } // 摺疊、轉向後鏡頭位置會晚一點才更新

    private void pick(List<MediaController> all) {
        MediaController y = null; if (all != null) for (MediaController c : all) if (YTM.equals(c.getPackageName())) { boolean p = c.getPlaybackState() != null && c.getPlaybackState().getState() == PlaybackState.STATE_PLAYING; if (y == null || p) y = c; if (p) break; } // 摺疊時播放器可能重開，跟著真的在播的那個
        if (y != null && music != null && y.getSessionToken().equals(music.getSessionToken())) return;
        if (music != null) music.unregisterCallback(cb);
        music = y; title = artist = ""; lines = null; shut = false; paused = 0; shown = -9;
        if (y == null) { idle(); state = ""; h.removeCallbacks(tick); if (panel != null) panel.hide(); if (Lock.live != null) Lock.live.end(); return; }
        y.registerCallback(cb, h); song();
    }
    private void song() {
        MediaMetadata m = music == null ? null : music.getMetadata(); if (m == null) return;
        String t = str(m, MediaMetadata.METADATA_KEY_TITLE), a = str(m, MediaMetadata.METADATA_KEY_ARTIST);
        if (t.equals(title) && a.equals(artist)) { if (panel != null) panel.song(title, artist, pic()); return; }
        title = t; artist = a; new1 = true; lines = Store.get(this).find(t, a); shut = false; shown = -9; pull(); run();
    }
    private android.graphics.Bitmap pic() { MediaMetadata m = music.getMetadata(); if (m == null) return null; android.graphics.Bitmap b = m.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART); return b != null ? b : m.getBitmap(MediaMetadata.METADATA_KEY_ART); }
    void paint() { if (Lock.live != null && music != null && !title.isEmpty()) Lock.live.paint(title, artist, pic(), lines, lines == null ? -1 : Lrc.at(lines, pos() + 120), getSharedPreferences("set", 0).getBoolean("zh", true), playing(), () -> music == null ? 0 : pos() + 120); }
    // 螢幕一關就先把歌詞頁放好，下次亮起來就看得到
    private final BroadcastReceiver scr = new BroadcastReceiver() { public void onReceive(Context c, Intent i) {
        if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) { if (playing() && lines != null && getSharedPreferences("set", 0).getBoolean("lock", true)) Lock.start(Listen.this); else if (Lock.live != null) Lock.live.end(); }
        else { Lock.skip = false; if (Lock.live != null) Lock.live.end(); }
    } };
    public void onCreate() { super.onCreate(); IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_OFF); f.addAction(Intent.ACTION_USER_PRESENT); registerReceiver(scr, f); }
    void key(String k) {
        if (k.equals("hide")) { shut = true; return; } if (music == null) return; MediaController.TransportControls t = music.getTransportControls();
        if (k.equals("prev")) t.skipToPrevious(); else if (k.equals("next")) t.skipToNext(); else if (playing()) t.pause(); else t.play();
    }
    void again() { shut = false; shown = -9; run(); if (panel != null && !title.isEmpty()) panel.again(); }
    void card() { shut = false; shown = -9; run(); if (panel != null && !title.isEmpty()) panel.open(!panel.isOpen()); }
    private static String str(MediaMetadata m, String k) { CharSequence s = m.getText(k); return s == null ? "" : s.toString(); }
    private boolean playing() { PlaybackState s = music == null ? null : music.getPlaybackState(); return s != null && (s.getState() == PlaybackState.STATE_PLAYING || s.getState() == PlaybackState.STATE_BUFFERING); }
    private long pos() {
        PlaybackState s = music.getPlaybackState(); if (s == null) return 0;
        return s.getPosition() + (s.getState() == PlaybackState.STATE_PLAYING ? (long) ((SystemClock.elapsedRealtime() - s.getLastPositionUpdateTime()) * s.getPlaybackSpeed()) : 0);
    }
    // 換歌、或這首還沒有詞時每分鐘問一次，Mac 剛寫好的就會出現
    void pull() { asked = SystemClock.elapsedRealtime(); Store.get(this).pull(fresh -> { if (fresh && !title.isEmpty()) { lines = Store.get(this).find(title, artist); shown = -9; run(); } }); }
    private final Runnable tick = this::run;
    private void run() {
        h.removeCallbacks(tick); if (music == null || panel == null || title.isEmpty()) return;
        boolean go = playing(); long t = SystemClock.elapsedRealtime();
        if (go && lines == null && t - asked > 60000) pull();
        if (shut || (!go && paused > 0 && t - paused > 60000)) { panel.hide(); shown = -9; if (Lock.live != null && !shut) Lock.live.end(); }
        else {
            int n = lines == null ? -1 : Lrc.at(lines, pos() + 120); state = lines == null ? "無歌詞" : "歌詞同步中";
            if (new1) { panel.song(title, artist, pic()); new1 = false; }
            if (n != shown) { panel.show(lines, n); shown = n; paint(); }
            panel.playing(go); if (Lock.live != null) Lock.live.playing(go);
        }
        if (go) h.postDelayed(tick, 100); else if (!shut) h.postDelayed(tick, 5000);
    }
}
