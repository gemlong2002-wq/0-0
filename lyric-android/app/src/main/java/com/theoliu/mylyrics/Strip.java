package com.theoliu.mylyrics;

import android.animation.ValueAnimator;
import android.content.*;
import android.graphics.*;
import android.provider.Settings;
import android.text.TextPaint;
import android.util.DisplayMetrics;
import android.view.*;
import java.util.List;
import java.util.function.LongSupplier;

/** 靈動島：歌詞待在狀態列那一條，不蓋到 App 內容；手指可以穿過去。 */
final class Strip extends View {
    private final WindowManager wm; private final SharedPreferences set; private final LongSupplier pos;
    private final WindowManager.LayoutParams at = new WindowManager.LayoutParams(-1, 1, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN, PixelFormat.TRANSLUCENT);
    private final TextPaint ink = new TextPaint(Paint.ANTI_ALIAS_FLAG), sub = new TextPaint(Paint.ANTI_ALIAS_FLAG); private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private boolean on, moving, bars = true, below; private String text = "", zh; private long from, to; private int accent = 0xffffd95a;
    private List<Fit.Page> pages; private float[] ends; private Rect lens; private boolean split; private float cx, cy, half, x0, x1, gapL, gapR, show = 1; private String tail;
    private final RectF now = new RectF(), goal = new RectF(), old = new RectF(); private ValueAnimator go; private final Runnable again = this::invalidate;

    Strip(Context c, LongSupplier pos) {
        super(c); this.pos = pos; wm = c.getSystemService(WindowManager.class); set = c.getSharedPreferences("set", 0); at.gravity = Gravity.TOP | Gravity.START; at.setTitle("我的歌詞島"); at.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        ink.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL)); sub.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL)); sub.setColor(0xccffffff); fill.setColor(Color.BLACK);
        setOnApplyWindowInsetsListener((v, i) -> { if (android.os.Build.VERSION.SDK_INT >= 30) { boolean b = i.isVisible(WindowInsets.Type.statusBars()); if (b != bars) { bars = b; animate().alpha(b ? 1 : 0).setDuration(200); post(this::place); } } return i; }); // 全螢幕看影片時讓開
    }
    private float dp(float v) { return v * getResources().getDisplayMetrics().density; }
    void accent(int c) { accent = c; invalidate(); }
    void moving(boolean m) { if (moving != m) { moving = m; invalidate(); } }

    void line(String s, String zh, long from, long to) {
        boolean same = on && s.equals(text) && from == this.from; text = s; this.zh = zh; this.from = from; this.to = to; if (!Settings.canDrawOverlays(getContext())) return;
        if (!on) { place(); wm.addView(this, at); on = true; } fit(!same);
    }
    void hide() { if (on) { wm.removeView(this); on = false; text = ""; now.setEmpty(); } }

    void place() {
        DisplayMetrics m = getResources().getDisplayMetrics(); int w = m.widthPixels, bar = Skin.bar(getContext()); lens = Skin.lens(getContext());
        split = lens != null && Math.abs(lens.centerX() - w / 2) < w * .06; boolean big = w >= dp(600);
        below = split && set.getBoolean("two", false); // 外螢幕要多一行中文時才往下多佔一點
        cy = split ? lens.centerY() : bar / 2f; half = Math.max(dp(11), Math.min(dp(15), Math.min(cy - dp(1), bar - cy + dp(2)))); float edge = dp((big ? 150 : 92) - set.getInt("wide", 0));
        cx = split ? lens.centerX() : w / 2f; x0 = edge; x1 = w - edge; if (!split && lens != null) { if (lens.centerX() > w / 2) x1 = Math.min(x1, lens.left - dp(14)); else x0 = Math.max(x0, lens.right + dp(14)); }
        gapL = split ? lens.left - dp(7) : cx; gapR = split ? lens.right + dp(7) : cx;
        at.height = Math.round(cy + half + (below ? dp(21) : 0) + 1);
        // 整條都在狀態列裡：系統的狀態列本來就在上層收手指，可以用實心黑。超出來、或全螢幕時：改成手指穿透（系統規定要半透明）
        boolean pass = !bars || at.height > bar + 2; at.alpha = pass ? .8f : 1; at.flags = pass ? at.flags | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE : at.flags & ~WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE;
        if (on) { wm.updateViewLayout(this, at); fit(false); }
    }
    private void fit(boolean fresh) {
        float pad = dp(12), base = dp(13.5f + set.getInt("big", 0)); float l = split ? gapL - x0 - pad : x1 - x0 - pad * 2, r = split ? x1 - gapR - pad : 0;
        for (float s = base; ; s -= dp(.5f)) { ink.setTextSize(s); pages = Fit.pages(text, l, r, ink::measureText); if (pages.size() == 1 || s <= dp(11.5f)) break; }
        if (pages.size() > 1) { ink.setTextSize(base); pages = Fit.pages(text, l, r, ink::measureText); }
        ends = new float[pages.size()]; float sum = 0; for (int i = 0; i < ends.length; i++) ends[i] = sum += ink.measureText(pages.get(i).left) + ink.measureText(pages.get(i).right);
        sub.setTextSize(Math.max(dp(11.5f), ink.getTextSize() * .92f)); tail = !split && zh != null && pages.size() == 1 && sum + dp(14) + sub.measureText(zh) <= l ? zh : null;
        aim(fresh);
    }
    private int page() { float d = ends[ends.length - 1] * done(); int i = 0; while (i < ends.length - 1 && d > ends[i]) i++; return i; }
    private float done() { return to <= from ? 1 : Math.max(0, Math.min(1, (pos.getAsLong() - from) / (float) (to - from))); }
    private int shown = -1;
    private void aim(boolean fresh) {
        int n = page(); Fit.Page p = pages.get(n); float pad = dp(12), l = ink.measureText(p.left), r = ink.measureText(p.right); shown = n;
        if (split) { float w = Math.max(l, r); if (below && zh != null) w = Math.max(w, Math.min(sub.measureText(zh), x1 - x0 - pad * 2) / 2 - (gapR - gapL) / 2); goal.set(gapL - w - pad, cy - half, gapR + w + pad, cy + half + (below && zh != null ? dp(21) : 0)); }
        else { float w = l + (tail == null ? 0 : dp(14) + sub.measureText(tail)) + pad * 2, a = Math.max(x0, Math.min(cx - w / 2, x1 - w)); goal.set(a, cy - half, a + w, cy + half); }
        if (now.isEmpty()) now.set(goal.centerX() - half, goal.top, goal.centerX() + half, cy + half);
        old.set(now); if (go != null) go.cancel(); show = fresh ? 0 : show;
        go = ValueAnimator.ofFloat(0, 1).setDuration(320); go.setInterpolator(new android.view.animation.PathInterpolator(.2f, .9f, .25f, 1));
        go.addUpdateListener(a -> { float t = (float) a.getAnimatedValue(); now.set(old.left + (goal.left - old.left) * t, old.top + (goal.top - old.top) * t, old.right + (goal.right - old.right) * t, old.bottom + (goal.bottom - old.bottom) * t); show = Math.max(show, t); invalidate(); }); go.start();
    }
    protected void onDraw(Canvas c) {
        if (pages == null) return; float d = done(); if (page() != shown) { show = 0; aim(true); }
        float r = Math.min(half, now.height() / 2); c.drawRoundRect(now, r, r, fill); c.save(); c.clipRect(now);
        Fit.Page p = pages.get(shown); float lit = ends[ends.length - 1] * d - (shown == 0 ? 0 : ends[shown - 1]), y = cy - (ink.ascent() + ink.descent()) / 2, w = ink.measureText(p.left);
        float x = split ? gapL - w : now.left + dp(12); word(c, p.left, x, y, lit); if (split) word(c, p.right, gapR, y, lit - w);
        sub.setAlpha(Math.round(200 * show)); if (tail != null) c.drawText(tail, x + w + dp(14), cy - (sub.ascent() + sub.descent()) / 2, sub);
        if (below && zh != null) { String z = android.text.TextUtils.ellipsize(zh, sub, now.width() - dp(24), android.text.TextUtils.TruncateAt.END).toString(); c.drawText(z, now.centerX() - sub.measureText(z) / 2, cy + half + dp(10) - (sub.ascent() + sub.descent()) / 2 - dp(1), sub); }
        c.restore(); removeCallbacks(again); if (moving && d < 1 && bars) postDelayed(again, 33);
    }
    private void word(Canvas c, String s, float x, float y, float lit) {
        if (s.isEmpty()) return; ink.setColor(Color.WHITE); ink.setAlpha(Math.round(150 * show)); c.drawText(s, x, y, ink); if (lit <= 0) return;
        c.save(); c.clipRect(x - dp(1), 0, x + lit, getHeight()); ink.setColor(accent); ink.setAlpha(Math.round(255 * show)); c.drawText(s, x, y, ink); c.restore();
    }
}
