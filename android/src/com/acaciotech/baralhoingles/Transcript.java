package com.acaciotech.baralhoingles;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Keeps everything that was said. After a pause, some recognizers start the text over and drop the
 * earlier words, so a guess that starts over closes the previous phrase instead of replacing it.
 */
final class Transcript {
  private String partial = "";
  private final List<String> closed = new ArrayList<>(); // words closed since the last result

  /** Returns the phrase that this guess closes, or "". */
  String guess(String text) {
    String done = "";
    String rest = withoutClosed(text);
    if (startsOver(partial, rest)) done = close();
    partial = rest;
    return done;
  }

  /** Returns the phrases that this result settles, in order. */
  List<String> result(String text) {
    List<String> out = new ArrayList<>();
    String rest = withoutClosed(text);
    if (rest.isEmpty() || startsOver(partial, rest)) { String done = close(); if (!done.isEmpty()) out.add(done); }
    if (!rest.isEmpty()) out.add(rest);
    partial = "";
    closed.clear();
    return out;
  }

  String partial() { return partial; }

  private String close() {
    String done = partial;
    closed.addAll(words(done));
    partial = "";
    return done;
  }

  /** A result may repeat the whole session, including phrases that were already closed. */
  private String withoutClosed(String text) {
    String t = text.trim();
    List<String> w = words(t);
    if (closed.isEmpty() || w.size() < closed.size() || !w.subList(0, closed.size()).equals(closed)) return t;
    String[] raw = t.split("\\s+");
    if (raw.length != w.size()) return t;
    StringBuilder b = new StringBuilder();
    for (int i = closed.size(); i < raw.length; i++) b.append(i > closed.size() ? " " : "").append(raw[i]);
    return b.toString();
  }

  static boolean startsOver(String before, String now) {
    List<String> a = words(before), b = words(now);
    if (a.size() < 2 || b.isEmpty() || b.size() >= a.size()) return false;
    int same = 0;
    while (same < b.size() && a.get(same).equals(b.get(same))) same++;
    return same == 0 || a.size() >= 4 && b.size() * 2 <= a.size() && same < b.size();
  }

  static List<String> words(String s) {
    List<String> out = new ArrayList<>();
    for (String w : s.trim().split("\\s+")) if (!w.isEmpty()) out.add(w.toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}']", ""));
    return out;
  }
}
