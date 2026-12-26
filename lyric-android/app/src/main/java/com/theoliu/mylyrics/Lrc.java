package com.theoliu.mylyrics;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.*;

final class Lrc {
    static final class Line { final long ms; final String text; String zh; Line(long ms, String text) { this.ms = ms; this.text = text; } }
    private static final Pattern TAG = Pattern.compile("\\[(\\d+):(\\d+(?:\\.\\d+)?)\\]");

    static boolean han(String s) { return s.codePoints().anyMatch(c -> Character.UnicodeScript.of(c) == Character.UnicodeScript.HAN); }
    // 同一時間的第二句中文是翻譯
    static List<Line> parse(String all) {
        List<Line> raw = new ArrayList<>(), out = new ArrayList<>();
        for (String row : all.split("\\r?\\n")) {
            String words = row.replaceAll("\\[[^\\]]*\\]", "").trim();
            if (words.isEmpty()) continue;
            Matcher m = TAG.matcher(row);
            while (m.find()) raw.add(new Line(Math.round((Integer.parseInt(m.group(1)) * 60 + Double.parseDouble(m.group(2))) * 1000), words));
        }
        raw.sort(Comparator.comparingLong(l -> l.ms));
        for (Line l : raw) {
            Line p = out.isEmpty() ? null : out.get(out.size() - 1);
            if (p != null && p.ms == l.ms && p.zh == null && !han(p.text) && han(l.text)) p.zh = l.text; else out.add(l);
        }
        return out;
    }
    static int at(List<Line> l, long ms) { int n = -1; while (n + 1 < l.size() && l.get(n + 1).ms <= ms) n++; return n; }
    /** 這一句大概唱到什麼時候：不超過下一句，也不讓短句拖太久 */
    static long end(List<Line> l, int n) {
        Line a = l.get(n); long need = Math.max(1200, a.text.codePoints().map(c -> c > 0x2e7f ? 330 : 95).sum() + 500L);
        return a.ms + (n + 1 < l.size() ? Math.min(need, Math.max(300, l.get(n + 1).ms - a.ms - 100)) : need);
    }
    static String norm(String s) { return s == null ? "" : Normalizer.normalize(s, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]", ""); }
    // 歌名要一樣；兩邊都有歌手時也要對得上，免得同名歌拿錯詞
    static int score(String title, String artist, String t, String a) {
        if (norm(title).isEmpty() || !norm(title).equals(norm(t))) return 0;
        String x = norm(artist), y = norm(a);
        if (x.isEmpty() || y.isEmpty()) return 1;
        return x.equals(y) ? 3 : x.contains(y) || y.contains(x) ? 2 : 0;
    }
}
