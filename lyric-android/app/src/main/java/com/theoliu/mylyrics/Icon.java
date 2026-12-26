package com.theoliu.mylyrics;

import android.content.Context;
import android.graphics.*;
import android.view.View;

/** 上一首、播放、暫停、下一首的圖示 */
final class Icon extends View {
    private String kind; private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG); private final Path a = new Path();
    Icon(Context c, String kind) { super(c); this.kind = kind; p.setColor(Color.WHITE); p.setStrokeJoin(Paint.Join.ROUND); p.setStyle(Paint.Style.FILL_AND_STROKE); setContentDescription(kind); setClickable(true); }
    void kind(String k) { if (!k.equals(kind)) { kind = k; setContentDescription(k); invalidate(); } }
    protected void onDraw(Canvas c) {
        float s = Math.min(getWidth(), getHeight()) * .36f, x = getWidth() / 2f, y = getHeight() / 2f; p.setStrokeWidth(s * .12f); a.reset();
        if (kind.equals("暫停")) { float w = s * .28f; c.drawRoundRect(x - s * .45f, y - s * .5f, x - s * .45f + w, y + s * .5f, 4, 4, p); c.drawRoundRect(x + s * .45f - w, y - s * .5f, x + s * .45f, y + s * .5f, 4, 4, p); return; }
        if (kind.equals("播放")) { a.moveTo(x - s * .35f, y - s * .55f); a.lineTo(x + s * .55f, y); a.lineTo(x - s * .35f, y + s * .55f); a.close(); c.drawPath(a, p); return; }
        c.save(); if (kind.equals("上一首")) c.scale(-1, 1, x, y); a.moveTo(x - s * .45f, y - s * .45f); a.lineTo(x + s * .3f, y); a.lineTo(x - s * .45f, y + s * .45f); a.close(); c.drawPath(a, p); c.drawRect(x + s * .4f, y - s * .45f, x + s * .5f, y + s * .45f, p); c.restore();
    }
}
