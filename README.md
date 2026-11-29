# AIハブ

入力したメッセージを、ボタン1つでClaudeかChatGPTの新しいチャットに渡すためのWebアプリ（PWA）です。

## 使い方
1. iPhoneのSafariで公開URLを開き、共有ボタン →「ホーム画面に追加」。
2. 真ん中の入力欄にメッセージを書き、「Claude」か「ChatGPT」のボタンを押す。
3. 押した方で新しいチャットが開き、本文が入った状態になる（同時にコピーもするので、入っていなければ貼り付ける）。

## しくみ
- 本文の受け渡しは `claude.ai/new?q=` と `chatgpt.com/?q=` を使う（非公式の仕様）。
- データは何も保存しない。

## ファイル
- `index.html` / `style.css` / `app.js`：アプリ本体
- `manifest.webmanifest` / `icons/`：ホーム画面用の情報とアイコン
- `sw.js`：オフライン用のService Worker（ファイルを更新したら中の `CACHE` の番号を上げる）
