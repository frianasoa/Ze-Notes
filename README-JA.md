# Ze Notes

**Zotero のハイライトを、1つのテーブルに。** ハイライトにタグを付けると、タグごとに列ができ、文献ごとに1行で並びます。Ze Notes は、Zotero の中で動く、文献レビューのための無料プラグインです。

**[ダウンロード](https://github.com/frianasoa/Ze-Notes/releases/latest)** · [ウェブサイト](https://frianasoa.github.io/Ze-Notes/index-ja.html) · [ガイド](https://frianasoa.github.io/Ze-Notes/guide-ja.html) · [English (original)](README.md)

> **翻訳に関する注記:** このファイルは英語版の翻訳で、訳文の確認はまだ行われていません。わかりにくい箇所や内容に確信が持てない箇所があれば、英語の原文 [README.md](README.md) を読むことをお勧めします。

[![PDFの一節をハイライトしてタグを付けると、タグごとに列があるテーブルが開き、Word にエクスポートできる](./docs/images/how-it-works.gif)](https://youtu.be/-k7j4ndPsRc)

*画像をクリックすると動画(英語、7分)が開きます。表示されている文献は架空のものです。*

## インストール

Zotero 7～11 が必要です。

1. `.xpi` ファイルを[ダウンロード](https://github.com/frianasoa/Ze-Notes/releases/latest)します。ブラウザがインストールしようとする場合は、リンクを右クリックして「名前を付けて保存」を選びます。
2. Zotero で「ツール → プラグイン」(バージョンによっては「アドオン」)を開きます。
3. ファイルをそのウィンドウにドラッグし、Zotero を再起動します。

## 最初のテーブル

1. ライブラリの PDF の一節をハイライトし、`Method` などのタグを付けます。ノートにもタグを付けられます。
2. その文献のコレクションを右クリックして「Show notes」を選びます。

「Method」列のあるテーブルがタブで開きます。[くわしい手順](https://frianasoa.github.io/Ze-Notes/guide-ja.html#最初のテーブル)

## できること

- **[テーブルでの作業](https://frianasoa.github.io/Ze-Notes/guide-ja.html#テーブルでの作業)。** ノートの編集、列の移動・非表示・色分け・幅の変更、絞り込み、並べ替え、語句の検索。
- **[大きなレビュー](https://frianasoa.github.io/Ze-Notes/guide-ja.html#大きなレビュー)。** 複数の研究の列をまとめ、サブコレクションをセクションやタブで表示し、重複している文献を統合できます。
- **[翻訳と画像の文字](https://frianasoa.github.io/Ze-Notes/guide-ja.html#翻訳と画像の文字)。** 引用とノートは Google または DeepL で翻訳し、画像の文字は Tesseract で読み取ります。
- **[AIに質問](https://frianasoa.github.io/Ze-Notes/guide-ja.html#aiに質問)。** 列、文献、セルについて質問できます。AIが PDF を読んで提案したハイライトから、残すものを選べます。許可したコレクションをAIプログラムに扱わせることもできます。
- **[保存と共有](https://frianasoa.github.io/Ze-Notes/guide-ja.html#保存と共有)。** Word、Excel、ウェブページ、Markdown にエクスポートするか、Dropbox で共同研究者にコレクションを送れます。

![列を2つ選び、Ask AI のパネルに質問を入力すると、回答の中の番号からテーブル内の出典に移動できる](./docs/images/ask-ai.gif)

*Ask AI: 回答の中の番号から出典に移動できます。文献は架空のもので、回答はこの例のために用意したものです。*

## データについて

- **ノートとハイライトは Zotero の中に残ります。** Ze Notes はそれらを表示し、変更も Zotero に保存します。Ze Notes を削除しても、ライブラリに残ります。
- **AIは任意です。** ご自身の API キー(OpenAI、Gemini、DeepSeek、Claude、その他のサービス)で動作します。質問の対象はそのサービスに送られ、料金もサービスから請求されます。サービス側で利用上限を設定してください。
- **APIキー**は、コンピュータが対応していれば、自分のアカウントだけが読み取れる形で保存されます。

[データの保存場所](https://frianasoa.github.io/Ze-Notes/guide-ja.html#データの場所)

## 動画

英語、チャプター付き。

| [![Ze-Notes for beginners](./docs/images/video-1.jpg)](https://youtu.be/-k7j4ndPsRc) | [![Ze-Notes for larger reviews](./docs/images/video-2.jpg)](https://youtu.be/iYhULAOvECs) | [![Ask AI about your notes](./docs/images/video-3.jpg)](https://youtu.be/FKo5hb5EwC0) |
|---|---|---|
| **初めての方へ**(7分): インストール、最初のテーブル、エクスポート | **大きなレビュー**(9分): フォルダ、複数の研究、重複、翻訳 | **ノートについてAIに質問**(9分): API キー、Ask AI、Reading pass |

## ヘルプ

検索のできる[ガイド](https://frianasoa.github.io/Ze-Notes/guide-ja.html)をご覧になるか、Zotero のバージョン、OS、再現手順を添えて[問題を報告](https://github.com/frianasoa/Ze-Notes/issues)してください。

## 開発者向け

このプラグインは TypeScript と React で書かれ、esbuild でバンドルされています。

```bash
git clone https://github.com/frianasoa/Ze-Notes.git
cd Ze-Notes
npm install
node commands/build.mjs
node commands/postbuild.mjs
```

最小化されたバンドルが `app/chrome/core/engine.js` に作られます。`npm run dev` は開発用ビルドを生成します。インストールするには、`app` フォルダの中身を zip にして、ファイル名を `zenotes.xpi` にします。(`npm run build` は、リポジトリに含まれていない作者用のパッケージ作成スクリプトも呼び出します。)

ほかのプログラムをテーブルにつなぐには: ウェブページ用の[ブラウザブリッジ](src/Core/Bridge/API.md)、AIプログラム用の [MCP サーバー](src/Core/Mcp/API.md)(英語)。
