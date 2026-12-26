package com.theoliu.mylyrics;

import android.content.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.hardware.display.DisplayManager;
import android.os.*;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.*;
import android.widget.*;
import java.util.List;
import java.util.function.LongSupplier;

/** 浮在其他 App 上的歌詞。兩種樣子：貼著鏡頭的「靈動島」、可以拖的「小藍框」。點一下展開，過幾秒自己收起來。 */
final class Panel {
    interface Host { void key(String what); }
    private final Context c; private final WindowManager wm; private final SharedPreferences set; private final Host host; private final LongSupplier pos;
    private final LinearLayout box, head, play, keys; private final ImageView art; private final TextView song, zh; private final TextView[] around = new TextView[4]; private final Sung now;
    private final Button cn, look, go; private final Handler h = new Handler(Looper.getMainLooper());
    private final WindowManager.LayoutParams at = new WindowManager.LayoutParams(-2, -2, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, 0, PixelFormat.TRANSLUCENT);
    private boolean on, open; private List<Lrc.Line> lines; private int n; private String title = "";
    private final Runnable fold = () -> open(false);

    Panel(Context c, Host host, LongSupplier pos) {
        this.c = c; this.host = host; this.pos = pos; wm = c.getSystemService(WindowManager.class); set = c.getSharedPreferences("set", 0);
        box = new LinearLayout(c); box.setOrientation(LinearLayout.VERTICAL); box.setClipToOutline(true);
        head = row(); art = new ImageView(c); art.setScaleType(ImageView.ScaleType.CENTER_CROP); GradientDrawable r = new GradientDrawable(); r.setCornerRadius(dp(10)); r.setColor(0xff333a66); art.setBackground(r); art.setClipToOutline(true);
        head.addView(art, new LinearLayout.LayoutParams(dp(46), dp(46))); song = new TextView(c); song.setTextColor(0xffc5ccff); song.setTextSize(14); song.setMaxLines(2); song.setEllipsize(TextUtils.TruncateAt.END); song.setPadding(dp(12), 0, 0, 0); head.addView(song, new LinearLayout.LayoutParams(0, -2, 1)); head.setGravity(Gravity.CENTER_VERTICAL); head.setPadding(0, 0, 0, dp(8));
        around[0] = side(); around[1] = side(); now = new Sung(c); box.addView(now); zh = new TextView(c); zh.setTextColor(0xffe6e9ff); box.addView(zh); around[2] = side(); around[3] = side();
        play = row(); round(play, "⏮", "prev"); go = round(play, "⏸", "play"); round(play, "⏭", "next");
        keys = row(); small("字小", v -> size(-2)); small("字大", v -> size(2)); cn = small("", v -> { set.edit().putBoolean("zh", !zhOn()).apply(); draw(); }); look = small("", v -> { set.edit().putString("look", island() ? "box" : "island").apply(); again(); }); small("隱藏", v -> { hide(); host.key("hide"); });
        at.setTitle("我的歌詞"); touch(); size(0);
    }
    private int dp(float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }
    private LinearLayout row() { LinearLayout l = new LinearLayout(c); l.setGravity(Gravity.CENTER); box.addView(l, new LinearLayout.LayoutParams(-1, -2)); return l; }
    private TextView side() { TextView t = new TextView(c); t.setTextColor(0xff8f9bea); t.setMaxLines(2); t.setEllipsize(TextUtils.TruncateAt.END); t.setPadding(0, dp(3), 0, dp(3)); box.addView(t); return t; }
    private Button key(LinearLayout row, String s, float size, LinearLayout.LayoutParams l, View.OnClickListener f) {
        Button b = new Button(c); b.setText(s); b.setTextColor(Color.WHITE); b.setTextSize(size); b.setAllCaps(false); b.setPadding(0, 0, 0, 0); b.setMinWidth(0); b.setMinimumWidth(0); b.setMinHeight(0); b.setMinimumHeight(0); b.setStateListAnimator(null); b.setMaxLines(1);
        GradientDrawable g = new GradientDrawable(); g.setColor(0x33ffffff); g.setCornerRadius(dp(24)); b.setBackground(g); l.setMargins(dp(3), dp(6), dp(3), 0); row.addView(b, l); b.setOnClickListener(v -> { stay(); f.onClick(v); }); return b;
    }
    private Button small(String s, View.OnClickListener f) { return key(keys, s, 13, new LinearLayout.LayoutParams(0, dp(40), 1), f); }
    private Button round(LinearLayout l, String s, String what) { Button b = key(l, s + "\uFE0E", 22, new LinearLayout.LayoutParams(dp(64), dp(48)), v -> host.key(what)); return b; }

    private boolean zhOn() { return set.getBoolean("zh", true); }
    boolean island() { return "island".equals(set.getString("look", "island")); }
    private void size(int d) {
        String k = island() ? "size-i" : "size"; float s = Math.max(13, Math.min(36, set.getFloat(k, island() ? 18 : 21) + d)); set.edit().putFloat(k, s).apply();
        now.setTextSize(s); zh.setTextSize(s * .8f); for (TextView t : around) t.setTextSize(s * .8f);
    }

    // ---- 位置 ----
    private DisplayMetrics scr() { return c.getResources().getDisplayMetrics(); }
    private String kind() { return scr().widthPixels > scr().heightPixels * .7 ? "wide" : "tall"; } // 摺疊機兩個螢幕各記各的
    private int bar() { int id = c.getResources().getIdentifier("status_bar_height", "dimen", "android"); return id > 0 ? c.getResources().getDimensionPixelSize(id) : dp(28); }
    /** 正上方中間的鏡頭孔；不在中間就回 null */
    private Rect lens() {
        Display d = c.getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY); DisplayCutout k = d == null ? null : d.getCutout(); if (k == null) return null;
        Rect r = k.getBoundingRectTop(); int w = scr().widthPixels; return r.isEmpty() || Math.abs(r.centerX() - w / 2) > w * .06 || r.width() > w / 2 ? null : r;
    }
    void place() {
        DisplayMetrics m = scr(); boolean i = island(); GradientDrawable bg = new GradientDrawable(); int side = dp(20), wide = Math.min(m.widthPixels - dp(16), dp(480));
        at.flags = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | (i ? WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN : 0);
        at.layoutInDisplayCutoutMode = i ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_DEFAULT;
        if (i) {
            Rect k = lens(); at.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL; at.x = 0; at.y = k == null ? bar() + dp(2) : 0;
            bg.setColor(Color.BLACK); float r = dp(26); if (k == null) bg.setCornerRadius(r); else bg.setCornerRadii(new float[]{0, 0, 0, 0, r, r, r, r});
            box.setPadding(side, k == null ? dp(9) : Math.max(k.bottom, bar()) + dp(1), side, dp(open ? 14 : 10)); box.setMinimumWidth(k == null ? 0 : k.width() + dp(70));
            at.width = open ? wide : -2; int max = open ? wide - side * 2 : Math.min(Math.round(m.widthPixels * .84f), dp(440)) - side * 2; for (TextView t : new TextView[]{now, zh}) t.setMaxWidth(max);
        } else {
            at.gravity = Gravity.TOP | Gravity.START; at.width = wide; bg.setColor(0xf01a2db5); bg.setCornerRadius(dp(20)); box.setPadding(dp(18), dp(12), dp(18), dp(12)); box.setMinimumWidth(0); now.setMaxWidth(wide); zh.setMaxWidth(wide);
            at.x = Math.round(set.getFloat("x" + kind(), .5f) * (m.widthPixels - at.width)); at.y = Math.round(set.getFloat("y" + kind(), .62f) * m.heightPixels);
        }
        int g = i ? Gravity.CENTER_HORIZONTAL : Gravity.START; for (int j = 0; j < box.getChildCount(); j++) { View v = box.getChildAt(j); if (v instanceof TextView) { ((TextView) v).setGravity(g); ((LinearLayout.LayoutParams) v.getLayoutParams()).width = at.width == -2 ? -2 : -1; ((LinearLayout.LayoutParams) v.getLayoutParams()).gravity = g; } }
        box.setBackground(bg); if (on) wm.updateViewLayout(box, at);
    }
    private void again() { size(0); draw(); place(); }
    private void touch() {
        int slop = ViewConfiguration.get(c).getScaledTouchSlop();
        box.setOnTouchListener(new View.OnTouchListener() {
            float x, y; int ox, oy; boolean moved;
            public boolean onTouch(View v, MotionEvent e) {
                DisplayMetrics m = scr(); float dx = e.getRawX() - x, dy = e.getRawY() - y;
                switch (e.getAction()) {
                    case MotionEvent.ACTION_DOWN: x = e.getRawX(); y = e.getRawY(); ox = at.x; oy = at.y; moved = false; return true;
                    case MotionEvent.ACTION_MOVE:
                        if (!moved && Math.hypot(dx, dy) < slop) return true; moved = true; if (island()) return true;
                        at.x = clamp(ox + (int) dx, m.widthPixels - at.width); at.y = clamp(oy + (int) dy, m.heightPixels - box.getHeight()); wm.updateViewLayout(box, at); return true;
                    case MotionEvent.ACTION_UP:
                        if (!moved) { v.performClick(); open(!open); }
                        else if (island()) { if (dy < -slop) open(false); else if (dy > slop) open(true); }
                        else set.edit().putFloat("x" + kind(), at.x / (float) Math.max(1, m.widthPixels - at.width)).putFloat("y" + kind(), at.y / (float) m.heightPixels).apply();
                        return true;
                }
                return false;
            }
        });
    }
    private static int clamp(int v, int max) { return Math.max(0, Math.min(v, Math.max(0, max))); }
    private void stay() { h.removeCallbacks(fold); if (open) h.postDelayed(fold, 8000); }
    void open(boolean o) { open = o; stay(); draw(); place(); }

    // ---- 內容 ----
    void song(String title, String artist, Bitmap pic) { this.title = title; song.setText(artist.isEmpty() ? title : title + "\n" + artist); art.setImageBitmap(pic); }
    void playing(boolean p) { go.setText(p ? "⏸\uFE0E" : "▶\uFE0E"); now.moving(p); }
    void show(List<Lrc.Line> l, int n) {
        lines = l; this.n = n; draw(); if (on || !Settings.canDrawOverlays(c)) return;
        place(); wm.addView(box, at); on = true;
    }
    private String row(int i) { return lines != null && i >= 0 && i < lines.size() ? lines.get(i).text : null; }
    private static void put(TextView t, String s) { t.setText(s); t.setVisibility(s == null ? View.GONE : View.VISIBLE); }
    private void draw() {
        Lrc.Line l = lines != null && n >= 0 && n < lines.size() ? lines.get(n) : null; String b = l == null ? lines == null ? "無歌詞" : null : zhOn() ? l.zh : null;
        if (l == null) now.line("♪ " + title, 0, 0, pos); else now.line(l.text, l.ms, Lrc.end(lines, n), pos);
        put(zh, b); boolean i = island();
        put(around[0], open ? row(n - 2) : null); put(around[1], open ? row(n - 1) : null); put(around[2], open || !i ? row(n + 1) : null); put(around[3], open ? row(n + 2) : null);
        for (View v : new View[]{head, play, keys}) v.setVisibility(open ? View.VISIBLE : View.GONE);
        cn.setText(zhOn() ? "中文開" : "中文關"); look.setText(i ? "小藍框" : "靈動島");
    }
    void hide() { if (on) { wm.removeView(box); on = false; open = false; h.removeCallbacks(fold); } }
}
