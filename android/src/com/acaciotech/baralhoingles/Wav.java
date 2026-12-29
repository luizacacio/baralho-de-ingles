package com.acaciotech.baralhoingles;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** 16-bit mono sound to a WAV file in mu-law, half the size and playable by the WebView. */
final class Wav {
  private Wav() { }

  static byte[] muLaw(byte[] pcm, int rate) {
    int n = pcm.length / 2;
    ByteBuffer b = ByteBuffer.allocate(58 + n + (n & 1)).order(ByteOrder.LITTLE_ENDIAN);
    b.put(ascii("RIFF")).putInt(50 + n + (n & 1)).put(ascii("WAVEfmt ")).putInt(18);
    b.putShort((short) 7).putShort((short) 1).putInt(rate).putInt(rate).putShort((short) 1).putShort((short) 8).putShort((short) 0);
    b.put(ascii("fact")).putInt(4).putInt(n).put(ascii("data")).putInt(n);
    for (int i = 0; i < n; i++) b.put(encode((short) ((pcm[2 * i + 1] << 8) | (pcm[2 * i] & 255))));
    return b.array();
  }

  static byte encode(short s) {
    int sign = s < 0 ? 0x80 : 0, v = Math.min(Math.abs((int) s), 32635) + 132, exp = 7;
    for (int mask = 0x4000; exp > 0 && (v & mask) == 0; mask >>= 1) exp--;
    return (byte) ~(sign | (exp << 4) | ((v >> (exp + 3)) & 15));
  }

  private static byte[] ascii(String s) {
    byte[] r = new byte[s.length()];
    for (int i = 0; i < r.length; i++) r[i] = (byte) s.charAt(i);
    return r;
  }
}
