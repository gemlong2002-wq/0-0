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
    private MediaController music; private Panel panel; private List<Lrc.Line> lines; private boolean shut; private long asked, paused; private String shown;
    private final MediaSessionManager.OnActiveSessionsChangedListener ses = this::pick;
    private final MediaController.Callback cb = new MediaController.Callback() {
        public void onMetadataChanged(MediaMetadata m) { song(); }
        public void onPlaybackStateChanged(PlaybackState s) { if (playing()) { shut &= paused == 0; paused = 0; } else if (paused == 0) paused = SystemClock.elapsedRealtime(); run(); }
        public void onSessionDestroyed() { pick(null); }
    };

    public void onListenerConnected() {
        live = this; if (panel == null) { panel = new Panel(this); panel.hidden = () -> shut = true; }
        MediaSessionManager m = getSystemService(MediaSessionManager.class); ComponentName me = new ComponentName(this, Listen.class);
        m.removeOnActiveSessionsChangedListener(ses); m.addOnActiveSessionsChangedListener(ses, me, h);
        pick(m.getActiveSessions(me)); pull();
    }
    public void onListenerDisconnected() { end(); }
    public void onDestroy() { end(); super.onDestroy(); }
    private void end() { live = null; getSystemService(MediaSessionManager.class).removeOnActiveSessionsChangedListener(ses); pick(null); }
    public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); if (panel != null) panel.place(); }

    private void pick(List<MediaController> all) {
        MediaController y = null; if (all != null) for (MediaController c : all) if (YTM.equals(c.getPackageName())) { y = c; break; }
        if (y != null && music != null && y.getSessionToken().equals(music.getSessionToken())) return;
        if (music != null) music.unregisterCallback(cb);
        music = y; title = artist = ""; lines = null; shut = false; paused = 0; shown = null;
        if (y == null) { state = ""; h.removeCallbacks(tick); if (panel != null) panel.hide(); return; }
        y.registerCallback(cb, h); song();
    }
    private void song() {
        MediaMetadata m = music == null ? null : music.getMetadata(); if (m == null) return;
        String t = str(m, MediaMetadata.METADATA_KEY_TITLE), a = str(m, MediaMetadata.METADATA_KEY_ARTIST);
        if (t.equals(title) && a.equals(artist)) return;
        title = t; artist = a; lines = Store.get(this).find(t, a); shut = false; shown = null; pull(); run();
    }
    private static String str(MediaMetadata m, String k) { CharSequence s = m.getText(k); return s == null ? "" : s.toString(); }
    private boolean playing() { PlaybackState s = music == null ? null : music.getPlaybackState(); return s != null && (s.getState() == PlaybackState.STATE_PLAYING || s.getState() == PlaybackState.STATE_BUFFERING); }
    private long pos() {
        PlaybackState s = music.getPlaybackState(); if (s == null) return 0;
        return s.getPosition() + (s.getState() == PlaybackState.STATE_PLAYING ? (long) ((SystemClock.elapsedRealtime() - s.getLastPositionUpdateTime()) * s.getPlaybackSpeed()) : 0);
    }
    // 換歌、或這首還沒有詞時每分鐘問一次，Mac 剛寫好的就會出現
    void pull() { asked = SystemClock.elapsedRealtime(); Store.get(this).pull(fresh -> { if (fresh && !title.isEmpty()) { lines = Store.get(this).find(title, artist); shown = null; run(); } }); }
    private final Runnable tick = this::run;
    private void run() {
        h.removeCallbacks(tick); if (music == null || panel == null || title.isEmpty()) return;
        boolean go = playing(); long t = SystemClock.elapsedRealtime();
        if (go && lines == null && t - asked > 60000) pull();
        if (shut || (!go && paused > 0 && t - paused > 60000)) { panel.hide(); shown = null; }
        else {
            String[] v = {"♪ " + title, null, null}; state = lines == null ? "無歌詞" : "歌詞同步中";
            if (lines == null) v[2] = "無歌詞";
            else { int n = Lrc.at(lines, pos() + 120); if (n >= 0) { v[0] = lines.get(n).text; v[1] = lines.get(n).zh; } if (n + 1 < lines.size()) v[2] = lines.get(n + 1).text; }
            String key = Arrays.toString(v); if (!key.equals(shown)) { panel.show(v[0], v[1], v[2]); shown = key; }
        }
        if (go) h.postDelayed(tick, 100); else if (!shut) h.postDelayed(tick, 5000);
    }
}
