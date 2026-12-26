package com.theoliu.mylyrics;

import android.content.Context;
import android.graphics.*;
import android.text.Layout;
import android.widget.TextView;
import java.util.function.LongSupplier;

/** 會跟著唱的那一句：唱過的部分變黃。只有每句的時間，句子裡面是照長度推估。 */
final class Sung extends TextView {
    private int accent = 0xffffd95a; private long from, to; private LongSupplier pos; private boolean moving; private final Runnable again = this::invalidate;
    Sung(Context c) { super(c); setTextColor(0xa6ffffff); setTypeface(Typeface.DEFAULT_BOLD); }
    /** to <= from 代表不用跟唱，整句黃色 */
    void line(String s, long from, long to, LongSupplier pos) {
        boolean same = s.contentEquals(getText()) && from == this.from; this.from = from; this.to = to; this.pos = pos;
        if (!same) { setText(s); animate().cancel(); setAlpha(0); setTranslationY(getTextSize() * .35f); animate().alpha(1).translationY(0).setDuration(200); }
        invalidate();
    }
    void accent(int c) { accent = c; invalidate(); }
    void moving(boolean m) { if (moving != m) { moving = m; invalidate(); } }
    protected void onDraw(Canvas c) {
        super.onDraw(c); Layout l = getLayout(); if (l == null || pos == null) return;
        float p = to <= from ? 1 : Math.max(0, Math.min(1, (pos.getAsLong() - from) / (float) (to - from))), all = 0;
        for (int i = 0; i < l.getLineCount(); i++) all += l.getLineWidth(i);
        float left = all * p; int color = getCurrentTextColor();
        for (int i = 0; i < l.getLineCount() && left > 0; i++) {
            float w = Math.min(left, l.getLineWidth(i)); left -= l.getLineWidth(i);
            c.save(); c.translate(getTotalPaddingLeft(), getTotalPaddingTop()); c.clipRect(l.getLineLeft(i), l.getLineTop(i), l.getLineLeft(i) + w, l.getLineBottom(i));
            getPaint().setColor(accent); l.draw(c); getPaint().setColor(color); c.restore();
        }
        removeCallbacks(again); if (moving && p < 1) postDelayed(again, 33);
    }
}
