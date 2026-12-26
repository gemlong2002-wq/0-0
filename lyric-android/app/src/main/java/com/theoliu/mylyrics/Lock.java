package com.theoliu.mylyrics;

import android.app.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import java.util.List;

/** 鎖定畫面的歌詞頁：播歌時蓋在鎖定畫面上。往上滑解鎖，按右上角回到原本的鎖定畫面。 */
public class Lock extends Activity {
    static volatile Lock live; static boolean skip; // skip：這次鎖定不要再出現
    private TextView song, zh; private final TextView[] around = new TextView[5]; private Sung now; private Icon go; private ImageView art; private View root; private float y0; private boolean seen;
    private final Handler h = new Handler(Looper.getMainLooper());
    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    static void start(android.content.Context c) {
        if (skip || live != null) return;
        c.startActivity(new android.content.Intent(c, Lock.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_ACTIVITY_NO_ANIMATION | android.content.Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS));
    }
    protected void onCreate(Bundle b) {
        super.onCreate(b); setShowWhenLocked(true); live = this;
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        LinearLayout v = new LinearLayout(this); v.setOrientation(LinearLayout.VERTICAL); v.setPadding(dp(28), dp(56), dp(28), dp(28)); root = v;
        TextClock t = new TextClock(this); t.setFormat24Hour("HH:mm"); t.setFormat12Hour("HH:mm"); t.setTextSize(64); t.setTextColor(Color.WHITE); t.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL)); t.setGravity(Gravity.CENTER); t.setIncludeFontPadding(false); v.addView(t, -1, -2);
        TextClock d = new TextClock(this); d.setFormat24Hour("M月d日 EEEE"); d.setFormat12Hour("M月d日 EEEE"); d.setTextSize(15); d.setTextColor(0xb0ffffff); d.setGravity(Gravity.CENTER); d.setPadding(0, dp(4), 0, 0); v.addView(d, -1, -2);
        LinearLayout mid = new LinearLayout(this); mid.setOrientation(LinearLayout.VERTICAL); mid.setGravity(Gravity.CENTER_VERTICAL); v.addView(mid, new LinearLayout.LayoutParams(-1, 0, 1));
        around[0] = side(mid, .45f); around[1] = side(mid, .7f); now = new Sung(this); now.setTextSize(30); now.setPadding(0, dp(10), 0, 0); mid.addView(now, -1, -2);
        zh = new TextView(this); zh.setTextSize(21); zh.setTextColor(0xe6ffffff); zh.setPadding(0, dp(4), 0, dp(10)); mid.addView(zh, -1, -2); around[2] = side(mid, .7f); around[3] = side(mid, .45f); around[4] = side(mid, .3f);
        LinearLayout f = new LinearLayout(this); f.setGravity(Gravity.CENTER_VERTICAL); art = new ImageView(this); art.setScaleType(ImageView.ScaleType.CENTER_CROP); GradientDrawable r = new GradientDrawable(); r.setCornerRadius(dp(10)); r.setColor(0x33ffffff); art.setBackground(r); art.setClipToOutline(true); f.addView(art, dp(48), dp(48));
        song = new TextView(this); song.setTextColor(0xc0ffffff); song.setTextSize(14); song.setMaxLines(2); song.setEllipsize(TextUtils.TruncateAt.END); song.setPadding(dp(12), 0, dp(8), 0); f.addView(song, new LinearLayout.LayoutParams(0, -2, 1));
        icon(f, "上一首", "prev"); go = icon(f, "暫停", "play"); icon(f, "下一首", "next"); v.addView(f, -1, -2);
        TextView hint = new TextView(this); hint.setText("往上滑解鎖"); hint.setTextSize(13); hint.setTextColor(0x80ffffff); hint.setGravity(Gravity.CENTER); hint.setPadding(0, dp(22), 0, dp(8)); v.addView(hint, -1, -2);
        FrameLayout all = new FrameLayout(this); all.addView(v, -1, -1); TextView x = new TextView(this); x.setText("✕"); x.setTextSize(20); x.setTextColor(0xa0ffffff); x.setGravity(Gravity.CENTER); x.setContentDescription("回到原本的鎖定畫面"); FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(dp(52), dp(52), Gravity.TOP | Gravity.END); p.topMargin = dp(44); p.rightMargin = dp(10); all.addView(x, p);
        x.setOnClickListener(q -> { skip = true; end(); });
        all.setOnApplyWindowInsetsListener((q, i) -> { v.setPadding(dp(28), dp(56), dp(28), dp(12) + i.getSystemWindowInsetBottom()); return i; });
        setContentView(all); if (Build.VERSION.SDK_INT >= 30) { WindowInsetsController k = getWindow().getInsetsController(); if (k != null) k.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS); }
        if (Listen.live != null) Listen.live.paint(); else end();
    }
    private TextView side(LinearLayout v, float a) { TextView t = new TextView(this); t.setTextSize(19); t.setTextColor(Color.WHITE); t.setAlpha(a); t.setMaxLines(2); t.setEllipsize(TextUtils.TruncateAt.END); t.setPadding(0, dp(7), 0, dp(7)); v.addView(t, -1, -2); return t; }
    private Icon icon(LinearLayout f, String s, String what) { Icon i = new Icon(this, s); f.addView(i, dp(52), dp(52)); i.setOnClickListener(v -> { if (Listen.live != null) Listen.live.key(what); }); return i; }
    private boolean locked() { return getSystemService(KeyguardManager.class).isKeyguardLocked(); }

    protected void onResume() { super.onResume(); h.postDelayed(() -> { if (!locked()) end(); }, 400); } // 還沒真的鎖上（剛關螢幕又打開）就不擋路
    protected void onDestroy() { if (live == this) live = null; h.removeCallbacksAndMessages(null); super.onDestroy(); }
    void end() { finish(); overridePendingTransition(0, 0); }
    public boolean dispatchTouchEvent(MotionEvent e) {
        if (e.getAction() == MotionEvent.ACTION_DOWN) y0 = e.getRawY();
        else if (e.getAction() == MotionEvent.ACTION_MOVE) { float d = Math.min(0, e.getRawY() - y0); root.setTranslationY(d * .4f); root.setAlpha(1 + d / dp(600)); }
        else if (e.getAction() == MotionEvent.ACTION_UP || e.getAction() == MotionEvent.ACTION_CANCEL) {
            root.animate().translationY(0).alpha(1).setDuration(150);
            if (y0 - e.getRawY() > dp(90)) { getSystemService(KeyguardManager.class).requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() { public void onDismissSucceeded() { end(); } }); MotionEvent c = MotionEvent.obtain(e); c.setAction(MotionEvent.ACTION_CANCEL); super.dispatchTouchEvent(c); c.recycle(); return true; }
        }
        return super.dispatchTouchEvent(e);
    }
    public void onBackPressed() { }

    void paint(String title, String artist, Bitmap pic, List<Lrc.Line> l, int n, boolean zhOn, boolean playing, java.util.function.LongSupplier pos) {
        int a = Skin.accent(pic); GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{Panel.mix(a, .26f), Panel.mix(a, .05f)}); getWindow().getDecorView().setBackground(g); now.accent(a);
        song.setText(artist.isEmpty() ? title : title + "\n" + artist); art.setImageBitmap(pic); Lrc.Line c = n >= 0 && l != null ? l.get(n) : null;
        if (c == null) now.line("♪ " + title, 0, 0, pos); else now.line(c.text, c.ms, Lrc.end(l, n), pos);
        String z = c == null ? l == null ? "無歌詞" : null : zhOn ? c.zh : null; zh.setText(z); zh.setVisibility(z == null ? View.GONE : View.VISIBLE);
        int[] at = {n - 2, n - 1, n + 1, n + 2, n + 3}; for (int i = 0; i < 5; i++) around[i].setText(l != null && at[i] >= 0 && at[i] < l.size() ? l.get(at[i]).text : "");
        playing(playing);
    }
    void playing(boolean p) { now.moving(p); go.kind(p ? "暫停" : "播放"); }
}
