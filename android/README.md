# Android app

A small native app in Java that shows the page of this repository and gives it the voice, the speech recognition and the microphone of the phone. No Gradle and no Capacitor.

```bash
sudo apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java default-jdk nodejs npm python3
bash build.sh   # creates baralho-de-ingles.apk
```

- `src/`: the Android side. `Listener.java` handles speech recognition without losing words when you pause.
- `android.js`: connects the page to the Android side.
- `build.sh`: copies the page, downloads the font and the Azure Speech SDK, and signs the APK.

The first build creates a signing key, `chave.jks` and `chave.senha`. Keep both and do not publish them: without them, a new version does not install over the old one. To release an update, increase `versionCode` in `AndroidManifest.xml`.
