# Android ラッパー

`web/index.html` を WebView で包んだ最小の Android アプリです。ネットワーク通信は遮断し、端末内だけで動きます。

## APK の作り方

Android Studio の JDK と Android SDK がある環境で:

```
cd android
./gradlew assembleDebug
```

`app/build/outputs/apk/debug/app-debug.apk` ができます（デバッグ署名のみ）。
