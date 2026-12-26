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
    private static volatile boolean busy; private static volatile int now = -1; private static long last = -1, no = -1; private static final Handler ui = new Handler(Looper.getMainLooper());
    static volatile String state = ""; static volatile Intent ask; // ask：系統要求本人確認時的畫面

    static PackageInfo me(Context c) { try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0); } catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); } }
    static boolean allowed(Context c) { return c.getPackageManager().canRequestPackageInstalls(); }
    private static int test(Context c) { return android.provider.Settings.Global.getInt(c.getContentResolver(), "lyric_ask", -1); } // 只給自動測試用
    private static SharedPreferences set(Context c) { return c.getSharedPreferences("set", 0); }
    /** 上一次的安裝還在進行（或等本人確認）就不要動它，否則會被自己取消 */
    private static boolean pending(Context c) { if (now < 0) return false; for (PackageInstaller.SessionInfo i : c.getPackageManager().getPackageInstaller().getMySessions()) if (i.getSessionId() == now) return true; now = -1; ask = null; return false; }
    /** 打開 App 時：剛按過取消就先別再跳出來 */
    static void look(Context c, Consumer<String> say) { if (no < 0 || SystemClock.elapsedRealtime() - no > 600000) run(c, say); }
    /** 沒在聽歌時順便看一下，最多半小時一次 */
    static void quiet(Context c) { if (test(c) >= 0) last = -1; long t = SystemClock.elapsedRealtime(); if (last >= 0 && t - last < 1800000) return; run(c, s -> { }); }

    static void run(Context x, Consumer<String> say) {
        if (busy || !allowed(x) || pending(x)) return; busy = true; last = SystemClock.elapsedRealtime(); Context c = x.getApplicationContext();
        new Thread(() -> {
            String s;
            try {
                JSONObject o = new JSONObject(Store.read(open(c, "version.json?" + System.currentTimeMillis()).getInputStream()));
                if (o.getLong("code") <= me(c).getLongVersionCode()) s = "已是最新"; else { boolean hand = test(c) >= 0 ? test(c) == 1 : set(c).getLong("silentFail", 0) == o.getLong("code"); set(c).edit().putLong("trying", o.getLong("code")).putBoolean("hand", hand).apply(); state = "正在更新到 " + o.getString("name"); install(c, o.getString("file"), hand); s = null; }
            } catch (Exception e) { s = "暫時連不上更新"; }
            busy = false; if (s != null) state = s; String t = state; ui.post(() -> say.accept(t));
        }).start();
    }
    private static HttpURLConnection open(Context c, String file) throws IOException { HttpURLConnection h = (HttpURLConnection) new URL(c.getString(R.string.updates) + file).openConnection(); h.setConnectTimeout(15000); h.setReadTimeout(30000); if (h.getResponseCode() != 200) throw new IOException(); return h; }
    private static void install(Context c, String file, boolean hand) throws IOException {
        PackageInstaller p = c.getPackageManager().getPackageInstaller(); for (PackageInstaller.SessionInfo i : p.getMySessions()) p.abandonSession(i.getSessionId());
        PackageInstaller.SessionParams q = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); q.setAppPackageName(c.getPackageName());
        if (Build.VERSION.SDK_INT >= 31) q.setRequireUserAction(hand ? PackageInstaller.SessionParams.USER_ACTION_REQUIRED : PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED); // 安靜裝不成過，就改成請本人按一次
        int id = p.createSession(q); now = id; try (PackageInstaller.Session s = p.openSession(id)) {
            try (InputStream i = open(c, file).getInputStream(); OutputStream w = s.openWrite("a", 0, -1)) { byte[] t = new byte[16384]; for (int n; (n = i.read(t)) > 0; ) w.write(t, 0, n); s.fsync(w); }
            s.commit(PendingIntent.getBroadcast(c, 0, new Intent(c, Update.class), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
        }
    }
    @Override public void onReceive(Context c, Intent i) {
        int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE), id = i.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1);
        if (now >= 0 && id != now) return; // 舊的那次，不管它
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { ask = i.getParcelableExtra(Intent.EXTRA_INTENT); state = "有新版，按這裡安裝"; if (Main.front != null) Main.front.confirm(); return; }
        now = -1; ask = null; if (s == PackageInstaller.STATUS_SUCCESS) return;
        String why = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE); set(c).edit().putString("updateWhy", s + " " + why).apply(); state = "更新沒裝成，按這裡再試";
        if (!set(c).getBoolean("hand", false)) { set(c).edit().putLong("silentFail", set(c).getLong("trying", 0)).apply(); if (Main.front != null) run(c, x -> { }); } else no = SystemClock.elapsedRealtime();
    }
}
