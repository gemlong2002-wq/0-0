package com.theoliu.mylyrics;

import static org.junit.Assert.*;
import java.util.List;
import org.junit.Test;

public class LrcTest {
    @Test public void bilingual() {
        List<Lrc.Line> l = Lrc.parse("[ti:x]\n[yt:abc]\n[00:05.00]Second line\n[00:05.00]第二句\n[00:01.50]First\n[01:02.25]純中文\n[01:02.25]中文二");
        assertEquals(4, l.size()); assertEquals(1500, l.get(0).ms); assertNull(l.get(0).zh); assertEquals("第二句", l.get(1).zh); assertNull(l.get(2).zh);
        assertEquals(-1, Lrc.at(l, 1499)); assertEquals(0, Lrc.at(l, 1500)); assertEquals(1, Lrc.at(l, 60000)); assertEquals(3, Lrc.at(l, 999999));
    }
    @Test public void sweep() {
        List<Lrc.Line> l = Lrc.parse("[00:01.00]Hi\n[00:20.00]One two three four five\n[00:21.00]End");
        assertEquals(2200, Lrc.end(l, 0)); assertEquals(20900, Lrc.end(l, 1)); assertTrue(Lrc.end(l, 2) > 21000);
    }
    @Test public void match() {
        assertEquals(3, Lrc.score("One-Side Safe", "Heaven Hazy", "One‐Side  Safe", "HEAVEN HAZY"));
        assertEquals(2, Lrc.score("A", "Heaven Hazy, Someone", "a", "Heaven Hazy"));
        assertEquals(1, Lrc.score("A", "", "a", "Heaven Hazy"));
        assertEquals(0, Lrc.score("A", "Coldplay", "a", "Heaven Hazy")); assertEquals(0, Lrc.score("", "x", "", "x")); assertEquals(0, Lrc.score("A", "x", "AB", "x"));
    }
    @Test public void fit() {
        Fit.Ruler r = String::length; List<Fit.Page> p = Fit.pages("The morning bus is late", 20, 20, r);
        assertEquals(1, p.size()); assertEquals("The morning", p.get(0).left); assertEquals("bus is late", p.get(0).right);
        p = Fit.pages("one two three four five six seven", 9, 9, r); StringBuilder b = new StringBuilder(); for (Fit.Page x : p) { assertTrue(x.left.length() <= 9 && x.right.length() <= 9); b.append(x.left).append(x.right); }
        assertTrue(p.size() > 1); assertEquals("onetwothreefourfivesixseven", b.toString().replace(" ", ""));
        p = Fit.pages("我數著沿路的燈，回家", 6, 6, r); assertEquals(1, p.size()); assertFalse(p.get(0).right.startsWith("，"));
        assertEquals("abcdefghij", String.join("", Fit.pages("abcdefghij", 4, 0, r).stream().map(x -> x.left).toList())); assertEquals(1, Fit.pages("a", 5, 5, r).size());
    }
}
