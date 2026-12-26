package com.theoliu.mylyrics;

import android.content.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.os.*;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.*;
import android.widget.*;
import java.util.List;
import java.util.function.LongSupplier;

/** 浮在其他 App 上的歌詞。平常待在狀態列（Strip）；叫出來時是一張卡片。也可以選可拖著走的「浮動框」。 */
final class Panel {
    interface Host { void key(String what); }
    private final Context c; private final WindowManager wm; private final SharedPreferences set; private final Host host; private final LongSupplier pos;
    private final LinearLayout box, head, play, keys; private final ImageView art; private final TextView song, zh; private final TextView[] around = new TextView[4]; private final Sung now;
    private final Button cn, look; private final Icon go; private Strip strip; private int accent = 0xffffd95a; private boolean gone; private final Handler h = new Handler(Looper.getMainLooper());
    private final WindowManager.LayoutParams at = new WindowManager.LayoutParams(-2, -2, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, 0, PixelFormat.TRANSLUCENT);
    private boolean on, open; private List<Lrc.Line> lines; private int n; private String title = "";
    private final Runnable fold = () -> open(false);

    Panel(Context c, Host host, LongSupplier pos) {
        this.c = c; this.host = host; this.pos = pos; wm = c.getSystemService(WindowManager.class); set = c.getSharedPreferences("set", 0);
        box = new LinearLayout(c); box.setOrientation(LinearLayout.VERTICAL); box.setClipToOutline(true);
        head = row(); art = new ImageView(c); art.setScaleType(ImageView.ScaleType.CENTER_CROP); GradientDrawable r = new GradientDrawable(); r.setCornerRadius(dp(10)); r.setColor(0xff333a66); art.setBackground(r); art.setClipToOutline(true);
        head.addView(art, new LinearLayout.LayoutParams(dp(46), dp(46))); song = new TextView(c); song.setTextColor(0xb0ffffff); song.setTextSize(14); song.setMaxLines(2); song.setEllipsize(TextUtils.TruncateAt.END); song.setPadding(dp(12), 0, 0, 0); head.addView(song, new LinearLayout.LayoutParams(0, -2, 1)); head.setGravity(Gravity.CENTER_VERTICAL); head.setPadding(0, 0, 0, dp(8));
        around[0] = side(); around[1] = side(); now = new Sung(c); box.addView(now); zh = new TextView(c); zh.setTextColor(0xe0ffffff); box.addView(zh); around[2] = side(); around[3] = side();
        strip = new Strip(c, pos, twice -> { if (twice) swap(); else open(true); }); play = row(); play.setPadding(0, dp(6), 0, 0); round("上一首", "prev"); go = round("暫停", "play"); round("下一首", "next");
        keys = row(); small("字小", v -> size(-2)); small("字大", v -> size(2)); cn = small("", v -> { set.edit().putBoolean("zh", !zhOn()).apply(); draw(); }); look = small("", v -> { swap(); }); small("隱藏", v -> { hide(); host.key("hide"); });
        at.setTitle("我的歌詞"); touch(); size(0);
        box.addOnLayoutChangeListener((v, a, b, d, e, f, g, i, j) -> { if (e - b != j - g) h.post(this::keep); });
    }
    private int dp(float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }
    private LinearLayout row() { LinearLayout l = new LinearLayout(c); l.setGravity(Gravity.CENTER); box.addView(l, new LinearLayout.LayoutParams(-1, -2)); return l; }
    private TextView side() { TextView t = new TextView(c); t.setTextColor(0x80ffffff); t.setMaxLines(2); t.setEllipsize(TextUtils.TruncateAt.END); t.setPadding(0, dp(3), 0, dp(3)); box.addView(t); return t; }
    private Button key(LinearLayout row, String s, float size, LinearLayout.LayoutParams l, View.OnClickListener f) {
        Button b = new Button(c); b.setText(s); b.setTextColor(Color.WHITE); b.setTextSize(size); b.setAllCaps(false); b.setPadding(0, 0, 0, 0); b.setMinWidth(0); b.setMinimumWidth(0); b.setMinHeight(0); b.setMinimumHeight(0); b.setStateListAnimator(null); b.setMaxLines(1);
        GradientDrawable g = new GradientDrawable(); g.setColor(0x1fffffff); g.setCornerRadius(dp(20)); b.setBackground(g); l.setMargins(dp(3), dp(6), dp(3), 0); row.addView(b, l); b.setOnClickListener(v -> { stay(); f.onClick(v); }); return b;
    }
    private Button small(String s, View.OnClickListener f) { return key(keys, s, 13, new LinearLayout.LayoutParams(0, dp(40), 1), f); }
    private Icon round(String s, String what) { Icon b = new Icon(c, s); play.addView(b, new LinearLayout.LayoutParams(dp(72), dp(52))); b.setOnClickListener(v -> { stay(); host.key(what); }); return b; }

    private boolean zhOn() { return set.getBoolean("zh", true); }
    boolean island() { return "island".equals(set.getString("look", "island")); }
    private void size(int d) {
        String k = "size"; float s = Math.max(13, Math.min(36, set.getFloat(k, 21) + d)); set.edit().putFloat(k, s).apply();
        now.setTextSize(s); zh.setTextSize(s * .8f); for (TextView t : around) t.setTextSize(s * .8f);
    }

    // ---- 位置 ----
    private DisplayMetrics scr() { return c.getResources().getDisplayMetrics(); }
    private String kind() { return scr().widthPixels > scr().heightPixels * .7 ? "wide" : "tall"; } // 摺疊機兩個螢幕各記各的
    void place() {
        strip.place(); DisplayMetrics m = scr(); boolean i = island(); GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{mix(accent, i ? .20f : .16f), mix(accent, .07f)}); int wide = Math.min(m.widthPixels - dp(16), dp(480));
        bg.setCornerRadius(dp(26)); box.setPadding(dp(20), dp(16), dp(20), dp(16)); at.width = wide;
        at.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH;
        if (i) { at.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL; at.x = 0; at.y = dp(8); }
        else { at.gravity = Gravity.TOP | Gravity.START; at.x = Math.round(set.getFloat("x" + kind(), .5f) * (m.widthPixels - at.width)); at.y = Math.round(set.getFloat("y" + kind(), .62f) * m.heightPixels); }
        box.setBackground(bg); box.setElevation(dp(8)); if (on) { wm.updateViewLayout(box, at); h.post(this::keep); }
    }
    private void keep() { if (!on || island()) return; int y = clamp(at.y, scr().heightPixels - box.getHeight() - dp(60)); if (y != at.y) { at.y = y; wm.updateViewLayout(box, at); } } // 長句變高時別掉出螢幕
    static int mix(int c, float k) { return 0xff000000 | (int) (12 + (Color.red(c) - 12) * k) << 16 | (int) (13 + (Color.green(c) - 13) * k) << 8 | (int) (18 + (Color.blue(c) - 18) * k); }
    private final Runnable tap = () -> open(!open);
    private void touch() {
        int slop = ViewConfiguration.get(c).getScaledTouchSlop();
        box.setOnTouchListener(new View.OnTouchListener() {
            float x, y; int ox, oy; boolean moved;
            public boolean onTouch(View v, MotionEvent e) {
                DisplayMetrics m = scr(); float dx = e.getRawX() - x, dy = e.getRawY() - y;
                switch (e.getAction()) {
                    case MotionEvent.ACTION_OUTSIDE: if (open && island()) open(false); return false; // 點旁邊就收起來
                    case MotionEvent.ACTION_DOWN: x = e.getRawX(); y = e.getRawY(); ox = at.x; oy = at.y; moved = false; return true;
                    case MotionEvent.ACTION_MOVE:
                        if (!moved && Math.hypot(dx, dy) < slop) return true; moved = true; if (island()) return true;
                        at.x = clamp(ox + (int) dx, m.widthPixels - at.width); at.y = clamp(oy + (int) dy, m.heightPixels - box.getHeight()); wm.updateViewLayout(box, at); return true;
                    case MotionEvent.ACTION_UP:
                        if (!moved) { v.performClick(); if (h.hasCallbacks(tap)) { h.removeCallbacks(tap); swap(); } else h.postDelayed(tap, 280); }
                        else if (island()) { if (dy < -slop) open(false); else if (dy > slop) open(true); }
                        else set.edit().putFloat("x" + kind(), at.x / (float) Math.max(1, m.widthPixels - at.width)).putFloat("y" + kind(), at.y / (float) m.heightPixels).apply();
                        return true;
                }
                return false;
            }
        });
    }
    private static int clamp(int v, int max) { return Math.max(0, Math.min(v, Math.max(0, max))); }
    private void stay() { h.removeCallbacks(fold); if (open) h.postDelayed(fold, 12000); }
    void open(boolean o) { open = o; stay(); draw(); place(); }
    boolean isOpen() { return open; }

    // ---- 內容 ----
    void song(String title, String artist, Bitmap pic) { this.title = title; song.setText(artist.isEmpty() ? title : title + "\n" + artist); art.setImageBitmap(pic); accent = Skin.accent(pic); strip.accent(accent); now.accent(accent); if (on) place(); }
    void playing(boolean p) { go.kind(p ? "暫停" : "播放"); now.moving(p); strip.moving(p); }
    void show(List<Lrc.Line> l, int n) { lines = l; this.n = n; gone = false; draw(); }
    private String row(int i) { return lines != null && i >= 0 && i < lines.size() ? lines.get(i).text : null; }
    private static void put(TextView t, String s) { t.setText(s); t.setVisibility(s == null ? View.GONE : View.VISIBLE); }
    private final Runnable quiet = () -> { if (lines == null) strip.hide(); };
    private void draw() {
        if (gone || !Settings.canDrawOverlays(c)) return; boolean i = island(); Lrc.Line l = lines != null && n >= 0 && n < lines.size() ? lines.get(n) : null; long end = l == null ? 0 : Lrc.end(lines, n);
        h.removeCallbacks(quiet);
        if (i && !open) { if (l == null) strip.line(lines == null ? "♪ " + title + "・無歌詞" : "♪ " + title, null, 0, 0); else strip.line(l.text, zhOn() ? l.zh : null, l.ms, end); if (lines == null) h.postDelayed(quiet, 5000); } else strip.hide(); // 沒有詞的歌，講一聲就收起來
        if (i && !open) { if (on) { wm.removeView(box); on = false; } return; }
        if (l == null) now.line("♪ " + title, 0, 0, pos); else now.line(l.text, l.ms, end, pos);
        put(zh, l == null ? lines == null ? "無歌詞" : null : zhOn() ? l.zh : null);
        put(around[0], open ? row(n - 2) : null); put(around[1], open ? row(n - 1) : null); put(around[2], row(n + 1)); put(around[3], open ? row(n + 2) : null);
        for (View v : new View[]{head, play, keys}) v.setVisibility(open ? View.VISIBLE : View.GONE);
        cn.setText(zhOn() ? "中文開" : "中文關"); look.setText(i ? "移動視窗" : "靈動島");
        if (!on) { place(); wm.addView(box, at); on = true; }
    }
    /** 靈動島 ⇄ 可以拖著走的視窗 */
    private void swap() { set.edit().putString("look", island() ? "box" : "island").apply(); open = false; h.removeCallbacks(fold); draw(); if (on) place(); }
    void again() { size(0); if (!gone) { draw(); place(); } }
    void hide() { gone = true; h.removeCallbacks(quiet); strip.hide(); if (on) { wm.removeView(box); on = false; } open = false; h.removeCallbacks(tap); h.removeCallbacks(fold); }
}
