package com.acaciotech.baralhoingles;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Shows the app from the APK's own files and lends it the phone's voice, speech recognition and microphone. */
public class MainActivity extends Activity {
  // Reserved by Google for local content. Requests to it never leave the phone.
  private static final String HOST = "appassets.androidplatform.net";
  private static final int ASK_MIC = 1, ASK_WEB_MIC = 2;

  final Handler main = new Handler(Looper.getMainLooper());
  private WebView web;
  private Listener listener;
  private boolean recordNext;
  private PermissionRequest webMic;
  private TextToSpeech tts;
  private boolean ttsFailed;
  private volatile boolean ttsReady;
  private Runnable ttsPending;
  private String voiceName = "";
  private float pitch = 1;

  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
  @Override protected void onCreate(Bundle state) {
    super.onCreate(state);
    listener = new Listener(this);
    web = new WebView(this);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    web.setWebViewClient(new Client());
    web.setWebChromeClient(new Chrome());
    web.addJavascriptInterface(new Bridge(), "NativeApp");
    setContentView(web);
    tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
      @Override public void onInit(final int status) {
        main.post(new Runnable() { @Override public void run() { ttsInit(status); } });
      }
    });
    web.loadUrl("https://" + HOST + "/index.html");
  }

  private class Client extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
      if (!HOST.equals(r.getUrl().getHost())) return null;
      String path = r.getUrl().getPath();
      try {
        return new WebResourceResponse(mime(path), "utf-8", getAssets().open("www" + path));
      } catch (IOException e) {
        WebResourceResponse none = new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        none.setStatusCodeAndReasonPhrase(404, "Not Found");
        return none;
      }
    }
    // Android 7+. The build uses an older android.jar, so there is no @Override here.
    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      Uri u = r.getUrl();
      if (HOST.equals(u.getHost())) return false;
      if ("https".equals(u.getScheme())) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (RuntimeException ignored) { }
      }
      return true;
    }
  }

  /** Lets the app's own pages, and only them, use the microphone (azure.js). */
  private class Chrome extends WebChromeClient {
    @Override public void onPermissionRequest(final PermissionRequest r) {
      main.post(new Runnable() { @Override public void run() {
        boolean mic = HOST.equals(r.getOrigin().getHost()) && r.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]);
        if (!mic) r.deny();
        else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) r.grant(r.getResources());
        else {
          if (webMic != null) webMic.deny();
          webMic = r;
          requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, ASK_WEB_MIC);
        }
      } });
    }
    @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (webMic == r) webMic = null; }
  }

  private static String mime(String p) {
    if (p.endsWith(".html")) return "text/html";
    if (p.endsWith(".js")) return "text/javascript";
    if (p.endsWith(".css")) return "text/css";
    if (p.endsWith(".svg")) return "image/svg+xml";
    if (p.endsWith(".json")) return "application/json";
    if (p.endsWith(".woff2")) return "font/woff2";
    return "application/octet-stream";
  }

  /** Sends an event to android.js. */
  void emit(final String type, final Object... pairs) {
    main.post(new Runnable() {
      @Override public void run() {
        try {
          JSONObject o = new JSONObject().put("type", type);
          for (int i = 0; i < pairs.length; i += 2) o.put((String) pairs[i], pairs[i + 1]);
          if (web != null) web.evaluateJavascript("nativeEvent(" + JSONObject.quote(o.toString()) + ")", null);
        } catch (JSONException ignored) { }
      }
    });
  }

  private class Bridge {
    @JavascriptInterface public boolean canListen() { return Listener.available(MainActivity.this); }
    @JavascriptInterface public boolean canRecord() { return listener.canRecord(); }
    @JavascriptInterface public String takeRecording() { return listener.takeRecording(); }
    @JavascriptInterface public void listen(final boolean record) {
      main.post(new Runnable() { @Override public void run() { askAndListen(record); } });
    }
    @JavascriptInterface public void stopListening() {
      main.post(new Runnable() { @Override public void run() { listener.stop(); } });
    }
    @JavascriptInterface public void speak(final int id, final String lines, final float rate) {
      main.post(new Runnable() { @Override public void run() { say(id, lines, rate); } });
    }
    @JavascriptInterface public void keepAwake(final boolean on) {
      main.post(new Runnable() { @Override public void run() {
        int flag = android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON;
        if (on) getWindow().addFlags(flag); else getWindow().clearFlags(flag);
      } });
    }
    @JavascriptInterface public String voices() { return englishVoices(); }
    @JavascriptInterface public void setVoice(final String name, final float tone) {
      main.post(new Runnable() { @Override public void run() { voiceName = name; pitch = tone; } });
    }
    @JavascriptInterface public void stopSpeaking() {
      main.post(new Runnable() { @Override public void run() { ttsPending = null; if (ttsReady) tts.stop(); } });
    }
  }

  private void askAndListen(boolean record) {
    recordNext = record;
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) listener.start(record);
    else requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, ASK_MIC);
  }

  @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
    boolean yes = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
    if (code == ASK_WEB_MIC && webMic != null) {
      if (yes) webMic.grant(webMic.getResources()); else webMic.deny();
      webMic = null;
    }
    if (code != ASK_MIC) return;
    if (yes) listener.start(recordNext);
    else emit("denied");
  }

  private void ttsInit(int status) {
    if (tts == null) return;
    ttsReady = status == TextToSpeech.SUCCESS && tts.setLanguage(Locale.US) >= TextToSpeech.LANG_AVAILABLE;
    ttsFailed = !ttsReady;
    if (ttsReady) tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
      @Override public void onStart(String id) { word(id, 0); }
      // Android 8+. The build uses an older android.jar, so there is no @Override here.
      public void onRangeStart(String id, int start, int end, int frame) { word(id, start); }
      @Override public void onDone(String id) { if (id.endsWith("!")) spoken(id, true); }
      @Override public void onError(String id) { spoken(id, false); }
      @Override public void onStop(String id, boolean interrupted) { spoken(id, true); }
    });
    emit("voices");
    if (ttsPending != null) { Runnable r = ttsPending; ttsPending = null; r.run(); }
  }
  private static boolean usable(Voice v) {
    return v != null && v.getLocale() != null && "en".equals(new Locale(v.getLocale().getLanguage()).getLanguage())
      && (v.getFeatures() == null || !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED));
  }
  /** Installed English voices. The ones that need internet are listed only when there is no other. */
  private String englishVoices() {
    JSONArray local = new JSONArray(), online = new JSONArray();
    try {
      TextToSpeech t = tts;
      if (t != null && ttsReady && t.getVoices() != null) for (Voice v : t.getVoices()) if (usable(v) && !v.getName().endsWith("-language"))
        (v.isNetworkConnectionRequired() ? online : local).put(new JSONObject().put("id", v.getName()).put("country", v.getLocale().getCountry()));
    } catch (Exception e) { /* some engines fail here: the default voice still works */ }
    return (local.length() > 0 ? local : online).toString();
  }
  private void applyVoice() {
    tts.setPitch(pitch);
    try {
      if (!voiceName.isEmpty() && tts.getVoices() != null) for (Voice v : tts.getVoices())
        if (v.getName().equals(voiceName) && usable(v) && tts.setVoice(v) == TextToSpeech.SUCCESS) return;
    } catch (Exception e) { /* keeps the default voice */ }
    tts.setLanguage(Locale.US);
  }

  private void word(String id, int start) {
    String[] p = id.replace("!", "").split("/");
    emit("word", "id", Integer.parseInt(p[0]), "line", Integer.parseInt(p[1]), "start", start);
  }
  private void spoken(String id, boolean ok) { emit("spoken", "id", Integer.parseInt(id.split("/")[0]), "ok", ok); }

  private void say(final int id, final String lines, final float rate) {
    if (ttsFailed) { emit("spoken", "id", id, "ok", false); return; }
    if (!ttsReady) {
      ttsPending = new Runnable() { @Override public void run() { say(id, lines, rate); } };
      return;
    }
    try {
      JSONArray a = new JSONArray(lines);
      applyVoice();
      tts.setSpeechRate(rate);
      // The "!" marks the last line, whose end finishes the reading.
      for (int i = 0; i < a.length(); i++)
        tts.speak(a.getString(i), i == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, id + "/" + i + (i == a.length() - 1 ? "!" : ""));
    } catch (JSONException e) { emit("spoken", "id", id, "ok", false); }
  }

  @Override public void onBackPressed() {
    if (web.canGoBack()) web.goBack(); else super.onBackPressed();
  }
  @Override protected void onPause() {
    listener.stop();
    if (ttsReady) tts.stop();
    web.onPause();
    super.onPause();
  }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() {
    listener.destroy();
    if (tts != null) { tts.shutdown(); tts = null; }
    web.destroy();
    web = null;
    super.onDestroy();
  }
}
