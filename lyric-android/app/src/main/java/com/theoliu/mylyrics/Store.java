package com.theoliu.mylyrics;

import android.content.Context;
import android.os.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** 手機裡的歌詞庫：向 Google 副本要「上次之後有變動的歌」，存檔後離線也能用。只在主執行緒讀寫 songs。 */
final class Store {
    private static Store one;
    static Store get(Context c) { if (one == null) one = new Store(c.getApplicationContext()); return one; }

    final Map<String, JSONObject> songs = new HashMap<>();
    String note = "";
    private long at; private boolean busy;
    private final Context c; private final File file;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService net = Executors.newSingleThreadExecutor();

    private Store(Context c) {
        this.c = c; file = new File(c.getFilesDir(), "songs.json");
        try { take(new JSONObject(new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8))); } catch (Exception e) { songs.clear(); at = 0; }
    }
    private boolean take(JSONObject o) throws JSONException {
        JSONArray l = o.optJSONArray("songs"); int n = l == null ? 0 : l.length();
        for (int i = 0; i < n; i++) { JSONObject s = l.getJSONObject(i); if (s.optBoolean("del")) songs.remove(s.getString("id")); else songs.put(s.getString("id"), s); }
        at = o.optLong("at", at); return n > 0;
    }
    List<Lrc.Line> find(String title, String artist) {
        JSONObject best = null; int top = 0;
        for (JSONObject s : songs.values()) { int n = Lrc.score(title, artist, s.optString("title"), s.optString("artist")); if (n > top) { top = n; best = s; } }
        List<Lrc.Line> l = best == null ? null : Lrc.parse(best.optString("lrc"));
        return l == null || l.isEmpty() ? null : l;
    }
    /** done(true) 代表有新歌詞 */
    void pull(java.util.function.Consumer<Boolean> done) {
        if (busy) return; busy = true; long since = at;
        net.execute(() -> {
            JSONObject got = null; String bad = "";
            try { got = ask(since); if (got.has("error")) { bad = "denied".equals(got.optString("error")) ? "通關碼不對" : got.optString("error"); got = null; } }
            catch (FileNotFoundException e) { bad = "缺少設定檔"; } catch (Exception e) { bad = "連不上歌詞庫"; }
            JSONObject g = got; String b = bad;
            ui.post(() -> {
                busy = false; note = b; boolean fresh = false;
                try { if (g != null && (fresh = take(g))) save(); } catch (Exception e) { note = "歌詞庫格式不對"; }
                done.accept(fresh);
            });
        });
    }
    private void save() throws Exception {
        byte[] b = new JSONObject().put("at", at).put("songs", new JSONArray(songs.values())).toString().getBytes(StandardCharsets.UTF_8);
        File t = new File(file.getPath() + ".new"); Files.write(t.toPath(), b); if (!t.renameTo(file)) throw new IOException();
    }
    private JSONObject ask(long since) throws Exception {
        // 第一次安裝的檔案才帶設定，之後線上更新的不帶；記在手機裡就一直能用
        File keep = new File(c.getFilesDir(), "config.json");
        try (InputStream i = c.getAssets().open("config.json")) { Files.write(keep.toPath(), read(i).getBytes(StandardCharsets.UTF_8)); } catch (FileNotFoundException e) { /* 用手機裡記著的 */ }
        JSONObject cfg = new JSONObject(read(new FileInputStream(keep)));
        HttpURLConnection h = (HttpURLConnection) new URL(cfg.getString("url")).openConnection();
        try {
            h.setConnectTimeout(15000); h.setReadTimeout(30000); h.setDoOutput(true); h.setRequestProperty("Content-Type", "text/plain;charset=utf-8");
            try (OutputStream o = h.getOutputStream()) { o.write(new JSONObject().put("k", cfg.getString("key")).put("op", "list").put("since", since).toString().getBytes(StandardCharsets.UTF_8)); }
            if (h.getResponseCode() != 200) throw new IOException();
            return new JSONObject(read(h.getInputStream()));
        } finally { h.disconnect(); }
    }
    static String read(InputStream i) throws IOException { try (i) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; for (int n; (n = i.read(b)) > 0; ) o.write(b, 0, n); return o.toString("UTF-8"); } }
}
