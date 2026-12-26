package com.theoliu.mylyrics;

import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.provider.Settings;
import android.util.DisplayMetrics;
import android.view.*;
import android.widget.*;

/** 浮在其他 App 上的小藍框：拖著移動，點一下叫出按鈕。 */
final class Panel {
    private final Context c; private final WindowManager wm; private final SharedPreferences set;
    private final LinearLayout box, keys; private final TextView now, zh, next; private final Button cn;
    private final WindowManager.LayoutParams at; private boolean on; Runnable hidden = () -> {};
    private String[] last = new String[3];

    Panel(Context c) {
        this.c = c; wm = c.getSystemService(WindowManager.class); set = c.getSharedPreferences("set", 0);
        box = new LinearLayout(c); box.setOrientation(LinearLayout.VERTICAL); box.setPadding(dp(18), dp(12), dp(18), dp(12));
        GradientDrawable bg = new GradientDrawable(); bg.setColor(0xf01a2db5); bg.setCornerRadius(dp(20)); box.setBackground(bg);
        now = text(0xffffe14d); now.setTypeface(Typeface.DEFAULT_BOLD); zh = text(Color.WHITE); next = text(0xffaab6ff); next.setSingleLine(); next.setEllipsize(android.text.TextUtils.TruncateAt.END);
        keys = new LinearLayout(c); keys.setVisibility(View.GONE); keys.setPadding(0, dp(8), 0, 0);
        key("字小", v -> size(-2)); key("字大", v -> size(2)); cn = key("", v -> { set.edit().putBoolean("zh", !zhOn()).apply(); label(); show(last[0], last[1], last[2]); }); key("隱藏", v -> { hide(); hidden.run(); });
        box.addView(keys); label(); size(0);
        at = new WindowManager.LayoutParams(0, -2, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL, PixelFormat.TRANSLUCENT);
        at.gravity = Gravity.TOP | Gravity.START; at.setTitle("我的歌詞"); drag();
    }
    private int dp(float n) { return Math.round(n * c.getResources().getDisplayMetrics().density); }
    private TextView text(int color) { TextView t = new TextView(c); t.setTextColor(color); box.addView(t); return t; }
    private Button key(String s, View.OnClickListener f) {
        Button b = new Button(c); b.setText(s); b.setTextColor(Color.WHITE); b.setTextSize(14); b.setAllCaps(false); b.setPadding(0, 0, 0, 0); b.setMinimumWidth(0); b.setMinWidth(0); b.setStateListAnimator(null);
        GradientDrawable g = new GradientDrawable(); g.setColor(0xff101c78); g.setStroke(dp(1), 0xff6f80ee); g.setCornerRadius(dp(8)); b.setBackground(g);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(0, dp(44), 1); l.setMargins(dp(3), 0, dp(3), 0); keys.addView(b, l); b.setOnClickListener(f); return b;
    }
    private boolean zhOn() { return set.getBoolean("zh", true); }
    private void label() { cn.setText(zhOn() ? "中文：開" : "中文：關"); }
    private void size(int d) { float s = Math.max(14, Math.min(36, set.getFloat("size", 21) + d)); set.edit().putFloat("size", s).apply(); now.setTextSize(s); zh.setTextSize(s * .8f); next.setTextSize(s * .68f); }

    // 摺疊機兩個螢幕大小不同，位置記成比例，各記各的
    private DisplayMetrics scr() { return c.getResources().getDisplayMetrics(); }
    private String kind() { return scr().widthPixels > scr().heightPixels * .7 ? "wide" : "tall"; }
    void place() {
        DisplayMetrics m = scr(); at.width = Math.min(m.widthPixels - dp(16), dp(460)); String k = kind();
        at.x = Math.round(set.getFloat("x" + k, .5f) * (m.widthPixels - at.width)); at.y = Math.round(set.getFloat("y" + k, .62f) * m.heightPixels);
        if (on) wm.updateViewLayout(box, at);
    }
    private void drag() {
        int slop = ViewConfiguration.get(c).getScaledTouchSlop();
        box.setOnTouchListener(new View.OnTouchListener() {
            float x, y; int ox, oy; boolean moved;
            public boolean onTouch(View v, MotionEvent e) {
                DisplayMetrics m = scr();
                switch (e.getAction()) {
                    case MotionEvent.ACTION_DOWN: x = e.getRawX(); y = e.getRawY(); ox = at.x; oy = at.y; moved = false; return true;
                    case MotionEvent.ACTION_MOVE:
                        if (!moved && Math.hypot(e.getRawX() - x, e.getRawY() - y) < slop) return true;
                        moved = true; at.x = clamp(ox + (int) (e.getRawX() - x), m.widthPixels - at.width); at.y = clamp(oy + (int) (e.getRawY() - y), m.heightPixels - box.getHeight()); wm.updateViewLayout(box, at); return true;
                    case MotionEvent.ACTION_UP:
                        if (moved) set.edit().putFloat("x" + kind(), at.x / (float) Math.max(1, m.widthPixels - at.width)).putFloat("y" + kind(), at.y / (float) m.heightPixels).apply();
                        else { v.performClick(); keys.setVisibility(keys.getVisibility() == View.GONE ? View.VISIBLE : View.GONE); }
                        return true;
                }
                return false;
            }
        });
    }
    private static int clamp(int v, int max) { return Math.max(0, Math.min(v, Math.max(0, max))); }

    void show(String a, String b, String n) {
        last = new String[]{a, b, n};
        now.setText(a == null ? "" : a); zh.setText(b); zh.setVisibility(b == null || !zhOn() ? View.GONE : View.VISIBLE); next.setText(n); next.setVisibility(n == null ? View.GONE : View.VISIBLE);
        if (on || !Settings.canDrawOverlays(c)) return;
        place(); wm.addView(box, at); on = true;
    }
    void hide() { if (on) { wm.removeView(box); on = false; keys.setVisibility(View.GONE); } }
}
