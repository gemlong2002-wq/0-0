package com.theoliu.mylyrics;

import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import android.os.*;
import java.io.*;
import java.net.*;
import java.util.function.Consumer;
import org.json.JSONObject;

/** 自己更新自己：網站上有新版就下載安裝，不用按。簽章不同的檔案系統會拒絕，所以只裝得進我們自己簽的版本。 */
public final class Update extends BroadcastReceiver {
    private static volatile boolean busy; private static long last = -1; private static final Handler ui = new Handler(Looper.getMainLooper());
    static volatile String state = ""; static volatile Intent ask; // ask：系統要求本人確認時的畫面

    static PackageInfo me(Context c) { try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0); } catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); } }
    static boolean allowed(Context c) { return c.getPackageManager().canRequestPackageInstalls(); }
    /** 沒在聽歌時順便看一下，最多半小時一次 */
    static void quiet(Context c) { long t = SystemClock.elapsedRealtime(); if (last >= 0 && t - last < 1800000) return; run(c, s -> { }); }

    static void run(Context x, Consumer<String> say) {
        if (busy || !allowed(x)) return; busy = true; last = SystemClock.elapsedRealtime(); Context c = x.getApplicationContext();
        new Thread(() -> {
            String s;
            try {
                JSONObject o = new JSONObject(Store.read(open(c, "version.json?" + System.currentTimeMillis()).getInputStream()));
                if (o.getLong("code") <= me(c).getLongVersionCode()) s = "已是最新"; else { install(c, o.getString("file")); s = "正在更新到 " + o.getString("name"); }
            } catch (Exception e) { s = "暫時連不上更新"; }
            busy = false; state = s; String t = s; ui.post(() -> say.accept(t));
        }).start();
    }
    private static HttpURLConnection open(Context c, String file) throws IOException { HttpURLConnection h = (HttpURLConnection) new URL(c.getString(R.string.updates) + file).openConnection(); h.setConnectTimeout(15000); h.setReadTimeout(30000); if (h.getResponseCode() != 200) throw new IOException(); return h; }
    private static void install(Context c, String file) throws IOException {
        PackageInstaller p = c.getPackageManager().getPackageInstaller(); for (PackageInstaller.SessionInfo i : p.getMySessions()) p.abandonSession(i.getSessionId());
        PackageInstaller.SessionParams q = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); q.setAppPackageName(c.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) q.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        try (PackageInstaller.Session s = p.openSession(p.createSession(q))) {
            try (InputStream i = open(c, file).getInputStream(); OutputStream w = s.openWrite("a", 0, -1)) { byte[] t = new byte[16384]; for (int n; (n = i.read(t)) > 0; ) w.write(t, 0, n); s.fsync(w); }
            s.commit(PendingIntent.getBroadcast(c, 0, new Intent(c, Update.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        }
    }
    @Override public void onReceive(Context c, Intent i) {
        int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { ask = i.getParcelableExtra(Intent.EXTRA_INTENT); state = "有新版，按這裡確認一次"; } else if (s != PackageInstaller.STATUS_SUCCESS) state = "更新沒裝成（" + s + "）";
    }
}
