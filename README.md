# TaskQuad
日本語・英語に対応した4エリアのタスク管理アプリです。

初回起動は空の状態です。既存の保存データは維持します。外観ボタンから7種類のデザインと5種類の書体を選べます。書体とQR生成ライブラリは同梱され、外部サイトへの接続は不要です。ライセンスは `web/assets/` 内にあります。

共有する公開URLは未設定です。共有画面で実際のHTTPS公開URLを設定すると、アプリURLだけのQRを生成・保存・共有できます。タスクの内容は共有しません。

## 試し方

Web版は `web/index.html` をブラウザで開きます。Android版のビルド手順は [android/README.md](android/README.md) を参照してください。

## 自動テスト

`web` ディレクトリで `npm install` 後に `npm test` を実行します。PlaywrightのChromium（`npx playwright install chromium`）または環境変数 `PLAYWRIGHT_EXECUTABLE_PATH` に指定したブラウザが必要です。詳細な検証結果は [web/tests/design-results.json](web/tests/design-results.json) に記録しています。
