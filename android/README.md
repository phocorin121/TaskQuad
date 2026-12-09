# Android ラッパー

`web/index.html` と `web/assets/` を WebView に同梱した Android アプリです。WebViewのネットワーク通信は遮断し、端末内だけで動きます。設定した公開URLはAndroid標準の共有画面に渡せます。QR・壁紙PNGの保存はAndroidの保存先選択画面を使用します。

既存版と同じアプリID・保存元URLを使用します。同じ署名のAPKで上書きインストールしてください。アンインストールすると保存データが消えるため、更新時はアンインストールしないでください。

## APK の作り方

Android Studio の JDK と Android SDK がある環境で:

```
cd android
./gradlew assembleDebug
./gradlew testDebugUnitTest lintDebug
```

`app/build/outputs/apk/debug/app-debug.apk` ができます（デバッグ署名のみ）。

日本語を含むパスでJUnitがクラスを読み込めない環境では、Gradleのinit scriptで全プロジェクトの `layout.buildDirectory` を英数字のみの書き込み可能なパスへ変更して実行してください。

## 実機確認

APKを端末へコピーして開き、必要な場合はそのファイル管理アプリからのインストールを許可します。デザイン・書体選択、タスクの追加・編集・完了直後の「元に戻す」、再起動後の保存、QR・壁紙の保存、標準共有、戻るボタンを確認してください。

ビルドと単体テストの成功は、実機での動作確認とは別です。今回の実機確認は未実施です。公開前には端末での確認と、Lintの残存警告（対象SDK、JavaScript有効化、バックアップ規則、アプリアイコン）の見直しが必要です。
