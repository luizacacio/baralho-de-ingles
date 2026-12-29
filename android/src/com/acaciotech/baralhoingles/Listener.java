package com.acaciotech.baralhoingles;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.concurrent.LinkedBlockingDeque;
import java.util.concurrent.TimeUnit;

/**
 * Listens in English until told to stop. Android 13 can keep one session open across pauses. Older
 * phones, and recognizers that ignore the request, end at each pause, so a new session starts.
 *
 * To keep the voice too, the app records it and feeds the same sound to the recognizer, because
 * Android gives the microphone to one app at a time. That also needs Android 13.
 */
class Listener implements RecognitionListener {
  private static final int RATE = 16000, TEN_MINUTES = 600000;
  private static final String GOOGLE = "com.google.android.googlequicksearchbox";

  private final MainActivity app;
  private SpeechRecognizer sr;
  private boolean srGoogle, googleFailed;
  private boolean active, inSession, heard;
  private Transcript said = new Transcript();
  private int misses, sessions, segments;
  private final StringBuilder errors = new StringBuilder();

  private Recorder recorder;
  private ParcelFileDescriptor source;
  private byte[] recording = new byte[0];

  private final Runnable next = new Runnable() { @Override public void run() { session(); } };
  private final Runnable giveUp = new Runnable() { @Override public void run() { if (sr != null) sr.cancel(); settle(""); finish(); } };

  Listener(MainActivity app) { this.app = app; }

  static boolean available(Context c) { return SpeechRecognizer.isRecognitionAvailable(c); }
  boolean canRecord() {
    return Build.VERSION.SDK_INT >= 33 && !app.getPreferences(Context.MODE_PRIVATE).getBoolean("noRecording", false);
  }

  /** The Google app understands accents better than most built-in recognizers, so it comes first. */
  private ComponentName google() {
    for (ResolveInfo r : app.getPackageManager().queryIntentServices(new Intent("android.speech.RecognitionService"), 0))
      if (GOOGLE.equals(r.serviceInfo.packageName)) return new ComponentName(GOOGLE, r.serviceInfo.name);
    return null;
  }

  private void prepare() {
    // Only the system's own recognizer is known to accept sound sent by the app.
    ComponentName g = recorder == null && !googleFailed ? google() : null;
    if (sr != null && srGoogle == (g != null)) return;
    if (sr != null) sr.destroy();
    srGoogle = g != null;
    sr = g != null ? SpeechRecognizer.createSpeechRecognizer(app, g) : SpeechRecognizer.createSpeechRecognizer(app);
    sr.setRecognitionListener(this);
  }

  void start(boolean record) {
    if (active || inSession) return;
    active = true; heard = false; misses = sessions = segments = 0; said = new Transcript(); errors.setLength(0);
    synchronized (this) { recording = new byte[0]; }
    if (record && canRecord()) {
      recorder = new Recorder();
      if (!recorder.begin()) recorder = null;
    }
    app.emit("listening");
    session();
  }

  void stop() {
    if (!active) return;
    active = false;
    app.main.removeCallbacks(next);
    if (!inSession) { finish(); return; }
    app.emit("finishing");
    if (recorder != null) recorder.finishInput(); // the end of the sound ends the session
    else sr.stopListening();
    app.main.postDelayed(giveUp, 6000);
  }

  private void session() {
    if (!active) return;
    prepare();
    sessions++;
    Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
    i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
    i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US");
    i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "en-US");
    i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
    i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, app.getPackageName());
    if (recorder != null) {
      try {
        ParcelFileDescriptor[] pipe = ParcelFileDescriptor.createPipe();
        source = pipe[0];
        recorder.feed(new ParcelFileDescriptor.AutoCloseOutputStream(pipe[1]));
        i.putExtra("android.speech.extra.AUDIO_SOURCE", source);
        i.putExtra("android.speech.extra.AUDIO_SOURCE_CHANNEL_COUNT", 1);
        i.putExtra("android.speech.extra.AUDIO_SOURCE_ENCODING", AudioFormat.ENCODING_PCM_16BIT);
        i.putExtra("android.speech.extra.AUDIO_SOURCE_SAMPLING_RATE", RATE);
        i.putExtra("android.speech.extra.SEGMENTED_SESSION", "android.speech.extra.AUDIO_SOURCE");
      } catch (IOException e) { dropRecording(); }
    }
    if (recorder == null) {
      // Ints on purpose: recognizers read these as Int.
      i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 5000);
      i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 5000);
      if (Build.VERSION.SDK_INT >= 33) {
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, TEN_MINUTES);
        i.putExtra("android.speech.extra.SEGMENTED_SESSION", RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS);
      }
    }
    inSession = true;
    try { sr.startListening(i); } catch (RuntimeException e) { onError(SpeechRecognizer.ERROR_CLIENT); }
  }

  private void endSession() {
    inSession = false;
    if (recorder != null) recorder.feed(null);
    if (source != null) { try { source.close(); } catch (IOException ignored) { } source = null; }
  }

  private void again(long wait) {
    if (active) app.main.postDelayed(next, wait); else finish();
  }

  private void settle(String text) {
    for (String t : said.result(text)) { heard = true; app.emit("final", "text", t); }
  }

  private void finish() {
    app.main.removeCallbacks(giveUp);
    app.main.removeCallbacks(next);
    active = false;
    endSession();
    int voiced = recorder == null ? -1 : recorder.voicedMs;
    String how = "Android " + Build.VERSION.SDK_INT + ", " + (srGoogle ? "Google" : "padrão do celular") + (recorder != null ? ", gravando" : "")
      + ", sessões " + sessions + ", trechos " + segments + (errors.length() > 0 ? ", erros" + errors : "");
    if (recorder != null) {
      byte[] r = recorder.end();
      recorder = null;
      synchronized (this) { recording = r; }
    }
    app.emit("idle", "how", how, "voicedMs", voiced);
  }

  /** Some phones refuse sound sent by the app. From then on, only listen. */
  private void dropRecording() {
    if (recorder != null) { recorder.end(); recorder = null; }
    app.getPreferences(Context.MODE_PRIVATE).edit().putBoolean("noRecording", true).apply();
    app.emit("norecording");
  }

  synchronized String takeRecording() {
    byte[] r = recording;
    recording = new byte[0];
    return r.length < RATE / 4 ? "" : Base64.encodeToString(Wav.muLaw(r, RATE), Base64.NO_WRAP);
  }

  private static String first(Bundle b) {
    ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
    return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0);
  }

  @Override public void onPartialResults(Bundle b) {
    String t = first(b);
    if (!inSession || t.isEmpty()) return;
    heard = true;
    String done = said.guess(t);
    if (!done.isEmpty()) app.emit("final", "text", done);
    app.emit("partial", "text", said.partial());
  }
  @Override public void onResults(Bundle b) {
    if (!inSession) return;
    settle(first(b));
    endSession();
    again(0);
  }
  // Android 13+. The build uses an older android.jar, so there is no @Override here.
  public void onSegmentResults(Bundle b) {
    if (!inSession) return;
    segments++;
    settle(first(b));
  }
  public void onEndOfSegmentedSession() {
    if (!inSession) return;
    settle("");
    endSession();
    again(0);
  }
  @Override public void onError(int e) {
    if (!inSession) return;
    errors.append(' ').append(e);
    settle("");
    boolean quiet = e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
    boolean waiting = e == SpeechRecognizer.ERROR_RECOGNIZER_BUSY, offline = e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT;
    boolean loud = recorder != null && recorder.voicedMs > 1500;
    endSession();
    if (recorder != null && !heard && !waiting && (!quiet || loud && ++misses > 1)) {
      dropRecording();
      again(200);
    } else if (srGoogle && !heard && !quiet && !waiting && !offline) {
      googleFailed = true; // use the phone's own recognizer instead
      again(200);
    } else if (quiet) again(100);
    else if (waiting && ++misses < 8) again(400);
    else {
      app.emit("failed", "code", e);
      finish();
    }
  }
  @Override public void onReadyForSpeech(Bundle b) { }
  @Override public void onBeginningOfSpeech() { }
  @Override public void onRmsChanged(float v) { }
  @Override public void onBufferReceived(byte[] b) { }
  @Override public void onEndOfSpeech() { }
  @Override public void onEvent(int t, Bundle b) { }

  void destroy() {
    app.main.removeCallbacks(next);
    app.main.removeCallbacks(giveUp);
    active = inSession = false;
    endSession();
    if (recorder != null) { recorder.end(); recorder = null; }
    if (sr != null) { sr.destroy(); sr = null; }
  }

  /** One thread reads the microphone and another feeds the recognizer, so no sound is lost while it restarts. */
  private static class Recorder extends Thread {
    private static final int MAX = RATE * 2 * 60 * 6; // six minutes
    private static final byte[] END = new byte[0];
    private AudioRecord mic;
    private final ByteArrayOutputStream all = new ByteArrayOutputStream();
    private final LinkedBlockingDeque<byte[]> waiting = new LinkedBlockingDeque<>();
    private OutputStream out; // guarded by this
    private volatile boolean on = true, input = true;
    volatile int voicedMs;

    boolean begin() {
      try {
        int size = Math.max(AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT), RATE * 2);
        mic = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size);
        if (mic.getState() != AudioRecord.STATE_INITIALIZED) { mic.release(); return false; }
        mic.startRecording();
        start();
        new Thread() { @Override public void run() { pump(); } }.start();
        return true;
      } catch (RuntimeException e) { return false; }
    }

    synchronized void feed(OutputStream o) {
      if (out != null) try { out.close(); } catch (IOException ignored) { }
      out = o;
      notifyAll();
    }

    /** Stops listening, sends what is still waiting and then closes the input. */
    void finishInput() { input = false; waiting.add(END); }

    @Override public void run() {
      byte[] b = new byte[3200]; // 100 ms
      while (on) {
        int n = mic.read(b, 0, b.length), peak = 0;
        if (n <= 0) break;
        if (!input) continue;
        for (int i = 0; i + 1 < n; i += 2) peak = Math.max(peak, Math.abs((b[i + 1] << 8) | (b[i] & 255)));
        if (peak > 1500) voicedMs += n / (RATE * 2 / 1000);
        synchronized (all) { if (all.size() < MAX) all.write(b, 0, n); }
        waiting.add(Arrays.copyOf(b, n));
      }
    }

    private void pump() {
      try {
        while (on) {
          byte[] b = waiting.poll(200, TimeUnit.MILLISECONDS);
          if (b == null) continue;
          OutputStream o;
          synchronized (this) {
            while (out == null && on) wait(200);
            o = out;
          }
          if (o == null) return;
          if (b == END) { feed(null); return; }
          try { o.write(b); } catch (IOException e) {
            waiting.addFirst(b); // this session is over: keep it for the next one
            synchronized (this) { if (out == o) out = null; }
          }
        }
      } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
    }

    byte[] end() {
      on = false;
      feed(null);
      try { mic.stop(); } catch (IllegalStateException ignored) { }
      try { join(500); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
      if (!isAlive()) mic.release();
      synchronized (all) { return all.toByteArray(); }
    }
  }
}
