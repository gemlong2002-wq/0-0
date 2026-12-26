package com.theoliu.mylyrics;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.View;
import android.widget.*;
import java.io.*;
import java.net.*;
import org.json.JSONObject;

/** 自己更新自己：看網站上有沒有新版，有就下載安裝。簽章不同的檔案系統會拒絕，所以只裝得進我們自己簽的版本。 */
final class Update {
    private final Activity a; private final Button b; private boolean busy;
    Update(Activity a, Button b) { this.a = a; this.b = b; b.setText("版本 " + mine()); b.setOnClickListener(v -> check()); }
    private PackageInfo me() { try { return a.getPackageManager().getPackageInfo(a.getPackageName(), 0); } catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); } }
    String mine() { return me().versionName; }
    private void say(String s, View.OnClickListener f) { a.runOnUiThread(() -> { b.setText(s); b.setOnClickListener(f); }); }

    void check() {
        if (busy) return; busy = true;
        new Thread(() -> {
            try {
                JSONObject o = new JSONObject(Store.read(open("version.json?" + System.currentTimeMillis()).getInputStream()));
                if (o.getLong("code") > me().getLongVersionCode()) say("更新到 " + o.getString("name") + "：" + o.optString("note"), v -> install(o)); else say("版本 " + mine() + "，已是最新", v -> check());
            } catch (Exception e) { say("版本 " + mine(), v -> check()); } finally { busy = false; }
        }).start();
    }
    private HttpURLConnection open(String file) throws Exception { HttpURLConnection h = (HttpURLConnection) new URL(a.getString(R.string.updates) + file).openConnection(); h.setConnectTimeout(15000); h.setReadTimeout(30000); if (h.getResponseCode() != 200) throw new IOException(); return h; }
    private void install(JSONObject o) {
        if (!a.getPackageManager().canRequestPackageInstalls()) { Toast.makeText(a, "打開「允許」後，再回來按一次更新", Toast.LENGTH_LONG).show(); a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName()))); return; }
        if (busy) return; busy = true; b.setText("下載中…");
        new Thread(() -> {
            PackageInstaller p = a.getPackageManager().getPackageInstaller();
            try {
                PackageInstaller.SessionParams q = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL); q.setAppPackageName(a.getPackageName());
                if (Build.VERSION.SDK_INT >= 31) q.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                try (PackageInstaller.Session s = p.openSession(p.createSession(q))) {
                    try (InputStream i = open(o.getString("file")).getInputStream(); OutputStream w = s.openWrite("a", 0, -1)) { byte[] t = new byte[16384]; for (int n; (n = i.read(t)) > 0; ) w.write(t, 0, n); s.fsync(w); }
                    s.commit(PendingIntent.getActivity(a, 0, new Intent(a, Main.class).setAction("installed"), PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
                }
                say("安裝中…", v -> install(o));
            } catch (Exception e) { say("更新沒成功，再按一次試試", v -> install(o)); } finally { busy = false; }
        }).start();
    }
    void result(Intent i) {
        if (!"installed".equals(i.getAction())) return; int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT); if (ask != null) a.startActivity(ask); }
        else if (s != PackageInstaller.STATUS_SUCCESS) { b.setText("沒有裝成功（" + s + "），再按一次檢查"); b.setOnClickListener(v -> check()); }
    }
}
