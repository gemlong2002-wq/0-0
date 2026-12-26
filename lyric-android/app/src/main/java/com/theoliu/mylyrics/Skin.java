package com.theoliu.mylyrics;

import android.content.*;
import android.content.pm.ApplicationInfo;
import android.graphics.*;
import android.hardware.display.DisplayManager;
import android.provider.Settings;
import android.view.*;

/** 螢幕與配色：狀態列多高、鏡頭孔在哪、專輯封面的主色。 */
final class Skin {
    static int bar(Context c) { int id = c.getResources().getIdentifier("status_bar_height", "dimen", "android"); return id > 0 ? c.getResources().getDimensionPixelSize(id) : Math.round(28 * c.getResources().getDisplayMetrics().density); }
    /** 上緣的鏡頭孔，沒有就回 null */
    static Rect lens(Context c) {
        if ((c.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) { String s = Settings.Global.getString(c.getContentResolver(), "lyric_lens"); if (s != null && !s.isEmpty() && !s.equals("null")) { String[] p = s.split(","); return new Rect(Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2]), Integer.parseInt(p[3])); } }
        Display d = c.getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY); DisplayCutout k = d == null ? null : d.getCutout(); if (k == null) return null;
        Rect r = k.getBoundingRectTop(); return r.isEmpty() || r.width() > c.getResources().getDisplayMetrics().widthPixels / 2 ? null : r;
    }
    static int accent(Bitmap b) {
        if (b == null) return 0xffffd95a; Bitmap s = Bitmap.createScaledBitmap(b, 12, 12, true); if (s.getConfig() == Bitmap.Config.HARDWARE) s = s.copy(Bitmap.Config.ARGB_8888, false);
        float[] h = new float[3], best = {48, .6f, 0}; float top = .12f;
        for (int x = 0; x < 12; x++) for (int y = 0; y < 12; y++) { Color.colorToHSV(s.getPixel(x, y), h); float v = h[1] * h[2]; if (v > top) { top = v; best = h.clone(); } }
        return Color.HSVToColor(new float[]{best[0], Math.max(.28f, Math.min(.55f, best[1])), 1}); // 壓低彩度、拉到最亮，在黑底上才清楚
    }
}
