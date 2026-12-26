package com.theoliu.mylyrics;

import java.util.*;

/** 把一句歌詞排進鏡頭左右兩格（right=0 代表只有一格）；放不下就分成幾頁，跟著唱的進度換頁。 */
final class Fit {
    interface Ruler { float width(String s); }
    static final class Page { final String left, right; Page(String l, String r) { left = l; right = r; } }

    static List<Integer> cuts(String s) {
        List<Integer> c = new ArrayList<>();
        for (int i = 1; i < s.length(); i++) if (s.charAt(i - 1) == ' ' || (s.charAt(i - 1) > 0x2e7f && s.charAt(i) > 0x2e7f && "，。！？、」』）".indexOf(s.charAt(i)) < 0)) c.add(i);
        c.add(s.length()); return c;
    }
    static List<Page> pages(String s, float left, float right, Ruler r) {
        s = s.trim().replaceAll("\\s+", " "); List<Page> out = new ArrayList<>(); List<Integer> c = cuts(s); int from = 0;
        while (from < s.length()) {
            int a = far(s, c, from, left, r), b = right > 0 && a < s.length() ? far(s, c, a, right, r) : a;
            if (right > 0 && b == s.length()) { // 最後一頁：左右盡量一樣長，看起來才置中
                float best = Float.MAX_VALUE;
                for (int x : c) if (x > from && x < s.length()) { float p = r.width(s.substring(from, x).trim()), q = r.width(s.substring(x).trim()); if (p <= left && q <= right && Math.abs(p - q) < best) { best = Math.abs(p - q); a = x; } }
            }
            out.add(new Page(s.substring(from, a).trim(), s.substring(a, b).trim())); from = b;
        }
        return out;
    }
    private static int far(String s, List<Integer> c, int from, float max, Ruler r) {
        int got = -1; for (int x : c) if (x > from) { if (r.width(s.substring(from, x).trim()) <= max) got = x; else break; }
        if (got > 0) return got;
        int x = from + 1; while (x < s.length() && r.width(s.substring(from, x + 1)) <= max) x++; return x; // 單一個字就太長，只好切開
    }
}
