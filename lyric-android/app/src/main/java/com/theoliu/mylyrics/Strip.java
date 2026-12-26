package com.theoliu.mylyrics;

import android.animation.*;
import android.content.*;
import android.graphics.*;
import android.provider.Settings;
import android.text.TextPaint;
import android.util.DisplayMetrics;
import android.view.*;
import java.util.List;
import java.util.function.LongSupplier;

/**
 * 靈動島：掛在狀態列下緣，上半在狀態列裡、下半露出來。
 * 狀態列的時間、播放標籤、鏡頭都在它上面，互不遮擋；手指只有點在黑色塊露出來的部分才歸它，其他都照常給底下的 App。
 */
final class Strip extends View {
    interface Act { void on(boolean twice); } // true：點兩下；false：往下拉或長按
    private static final float TALL = 29, HANG = 22, ROW = 21;
    private final WindowManager wm; private final SharedPreferences set; private final LongSupplier pos; private final GestureDetector hand;
    private final WindowManager.LayoutParams at = new WindowManager.LayoutParams(1, 1, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT);
    private final TextPaint ink = new TextPaint(Paint.ANTI_ALIAS_FLAG), sub = new TextPaint(Paint.ANTI_ALIAS_FLAG); private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private boolean on, moving, bars = true; private String text = "", zh; private long from, to; private int accent = 0xffffd95a;
    private List<Fit.Page> pages; private float[] ends; private float room, show = 1, w, h, w0, h0, w1, h1; private String tail; private boolean row; private int shown = -1;
    private ValueAnimator go; private final Runnable again = this::invalidate; private long last;

    Strip(Context c, LongSupplier pos, Act act) {
        super(c); this.pos = pos; wm = c.getSystemService(WindowManager.class); set = c.getSharedPreferences("set", 0); at.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL; at.setTitle("我的歌詞島"); at.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        ink.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL)); sub.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL)); sub.setColor(0xccffffff); fill.setColor(Color.BLACK);
        hand = new GestureDetector(c, new GestureDetector.SimpleOnGestureListener() {
            public boolean onDown(MotionEvent e) { return true; }
            public void onLongPress(MotionEvent e) { act.on(false); }
            public boolean onFling(MotionEvent a, MotionEvent b, float x, float y) { if (y > Math.abs(x)) act.on(false); return true; }
        });
        setOnTouchListener((v, e) -> { // 兩下自己判斷：系統的限制（間隔 40～300 毫秒）太嚴，常常點了沒反應
            if (e.getActionMasked() == MotionEvent.ACTION_DOWN) { long gap = e.getEventTime() - last; android.util.Log.i("lyric", "tap gap " + gap); last = e.getEventTime(); if (gap < 450) { last = 0; MotionEvent x = MotionEvent.obtain(e); x.setAction(MotionEvent.ACTION_CANCEL); hand.onTouchEvent(x); x.recycle(); post(() -> act.on(true)); return true; } }
            return hand.onTouchEvent(e);
        });
        setOnApplyWindowInsetsListener((v, i) -> { if (android.os.Build.VERSION.SDK_INT >= 30) { boolean b = i.isVisible(WindowInsets.Type.statusBars()); if (b != bars) { bars = b; animate().alpha(b ? 1 : 0).setDuration(200); post(this::place); } } return i; }); // 全螢幕看影片時讓開
    }
    private float dp(float v) { return v * getResources().getDisplayMetrics().density; }
    void accent(int c) { accent = c; invalidate(); }
    void moving(boolean m) { if (moving != m) { moving = m; invalidate(); } }

    void line(String s, String zh, long from, long to) {
        boolean same = on && s.equals(text) && from == this.from; text = s; this.zh = zh; this.from = from; this.to = to; if (!Settings.canDrawOverlays(getContext())) return;
        if (!on) { w = h = 0; place(); on = true; fit(!same); wm.addView(this, at); } else fit(!same);
    }
    void hide() { if (on) { if (go != null) go.cancel(); wm.removeView(this); on = false; text = ""; } }

    void place() {
        DisplayMetrics m = getResources().getDisplayMetrics(); int wide = m.widthPixels, bar = Skin.bar(getContext()); Rect k = Skin.lens(getContext()); boolean big = wide >= dp(600);
        float top = Math.max(dp(1), bar + dp(HANG - TALL)); if (k != null && Math.abs(k.centerX() - wide / 2) < wide * .1 && top < k.bottom + dp(3)) top = k.bottom + dp(3);
        at.y = Math.round(top); room = wide / 2f - dp(big ? 212 : 8); if (k != null && top < k.bottom && k.centerX() > wide / 2) room = Math.min(room, k.left - dp(12) - wide / 2f);
        at.flags = bars ? at.flags & ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE : at.flags | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        if (on) { wm.updateViewLayout(this, at); fit(false); }
    }
    private void fit(boolean fresh) {
        float max = room * 2 - dp(28), base = 13.5f + set.getInt("big", 0), s = base; tail = null; row = false;
        if (zh != null) for (float t = base; t >= 11.5f; t -= .5f) { sizes(t); if (ink.measureText(text) + dp(14) + sub.measureText(zh) <= max) { tail = zh; s = t; break; } } // 原文、中文並排
        if (tail == null) for (s = base; ; s -= .5f) { sizes(s); if (ink.measureText(text) <= max) break; if (s <= 11.5f) { s = base; break; } }
        sizes(s); pages = Fit.pages(text, max, 0, ink::measureText); row = tail == null && zh != null && set.getBoolean("two", true);
        ends = new float[pages.size()]; float sum = 0; for (int i = 0; i < ends.length; i++) ends[i] = sum += ink.measureText(pages.get(i).left);
        aim(fresh);
    }
    private void sizes(float s) { ink.setTextSize(dp(s)); sub.setTextSize(dp(Math.max(11.5f, s * .92f))); }
    private float done() { return to <= from ? 1 : Math.max(0, Math.min(1, (pos.getAsLong() - from) / (float) (to - from))); }
    private int page() { float d = ends[ends.length - 1] * done(); int i = 0; while (i < ends.length - 1 && d > ends[i]) i++; return i; }
    private float content() { return ink.measureText(pages.get(shown).left) + (tail == null ? 0 : dp(14) + sub.measureText(tail)); }
    private void size(float a, float b) { int x = Math.round(a), y = Math.round(b); if (at.width == x && at.height == y) return; at.width = x; at.height = y; if (on && isAttachedToWindow()) wm.updateViewLayout(this, at); }
    private void aim(boolean fresh) {
        shown = page(); w1 = content(); if (row) w1 = Math.max(w1, Math.min(sub.measureText(zh), room * 2 - dp(28))); w1 += dp(28); h1 = dp(TALL + (row ? ROW : 0)); if (w == 0) { w = h1; h = h1; }
        if (go != null) go.cancel(); w0 = w; h0 = h; show = fresh ? 0 : show; size(Math.max(w0, w1), Math.max(h0, h1)); // 視窗置中，先放大再縮，黑色塊才不會跳
        go = ValueAnimator.ofFloat(0, 1).setDuration(320); go.setInterpolator(new android.view.animation.PathInterpolator(.2f, .9f, .25f, 1));
        go.addUpdateListener(a -> { float t = (float) a.getAnimatedValue(); w = w0 + (w1 - w0) * t; h = h0 + (h1 - h0) * t; show = Math.max(show, t); invalidate(); });
        go.addListener(new AnimatorListenerAdapter() { boolean off; public void onAnimationCancel(Animator a) { off = true; } public void onAnimationEnd(Animator a) { if (!off) size(w1, h1); } }); go.start();
    }
    protected void onDraw(Canvas c) {
        if (pages == null) return; float d = done(); if (page() != shown) aim(true);
        c.translate((getWidth() - w) / 2, 0); float r = Math.min(dp(TALL) / 2, h / 2); c.drawRoundRect(0, 0, w, h, r, r, fill); c.save(); c.clipRect(0, 0, w, h);
        String s = pages.get(shown).left; float lit = ends[ends.length - 1] * d - (shown == 0 ? 0 : ends[shown - 1]), cy = dp(TALL) / 2, y = cy - (ink.ascent() + ink.descent()) / 2, x = (w - content()) / 2, z = cy - (sub.ascent() + sub.descent()) / 2;
        ink.setColor(Color.WHITE); ink.setAlpha(Math.round(150 * show)); c.drawText(s, x, y, ink);
        if (lit > 0) { c.save(); c.clipRect(x - dp(1), 0, x + lit, h); ink.setColor(accent); ink.setAlpha(Math.round(255 * show)); c.drawText(s, x, y, ink); c.restore(); }
        sub.setAlpha(Math.round(200 * show)); if (tail != null) c.drawText(tail, x + ink.measureText(s) + dp(14), z, sub);
        if (row) { String v = android.text.TextUtils.ellipsize(zh, sub, w1 - dp(26), android.text.TextUtils.TruncateAt.END).toString(); c.drawText(v, (w - sub.measureText(v)) / 2, z + dp(ROW - 1), sub); }
        c.restore(); removeCallbacks(again); if (moving && d < 1 && bars) postDelayed(again, 33);
    }
}
