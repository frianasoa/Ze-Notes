---
layout: guide
lang: ja
title: ガイド
description: "Ze Notes のインストール、Zotero のハイライトとノートからのテーブルの作成、整理、AIへの質問、エクスポートの方法。"
image: /images/social.jpg
---

インストールして最初のテーブルを作ったら、必要な部分を開いてください。▶ のリンクは動画(英語)の該当箇所を開きます。

<nav class="menu" aria-label="目次" markdown="1">
<details open markdown="1">
<summary>目次</summary>
<input id="find" type="search" placeholder="ガイド内を検索" aria-label="ガイド内を検索">
<p id="none" hidden>見つかりません。別の言葉で試してください。</p>

* TOC
{:toc}

</details>
</nav>

## まずはここから

### Ze Notes のインストール

必要なのは Zotero 7～11 だけです。AIや翻訳サービスのキー、画像の文字を読み取る Tesseract は任意です。

▶ 動画(英語): [Install Ze-Notes](https://youtu.be/-k7j4ndPsRc?t=47)

1. リリースページにアクセスします: <https://github.com/frianasoa/Ze-Notes/releases/>
2. 最新の `.xpi` ファイルをダウンロードします。ブラウザがインストールを試みて失敗する場合は、リンクを右クリックして「名前を付けて保存」を選んでください。
3. Zotero で「ツール → アドオン」(Zotero のバージョンによっては「プラグイン」)を開きます。
4. `.xpi` ファイルをそのウィンドウにドラッグします。または、右上の歯車アイコンをクリックして「Install Add-on From File」を選び、ファイルを指定します。
5. Zotero を再起動します。

Zotero プラグイン全般については <https://www.zotero.org/support/plugins> を参照してください。

### 最初のテーブル

▶ 動画(英語): [Your first table](https://youtu.be/-k7j4ndPsRc?t=81)

1. Zotero で、ファイルをコレクション(フォルダ)に入れて管理します。
2. アイテムにノートを追加するか、添付ファイルに注釈や注釈コメントを付けます。ノートまたは注釈にタグを付けます。タグがテーブルの列になります。
3. コレクションを右クリックして「Show notes」を選びます。同じ操作は「ツール → Ze Notes → Show notes」からも実行でき、グループやライブラリ全体を選択した状態でも機能します。
4. ノートと注釈を含むテーブルのタブが開きます。

<picture><source media="(prefers-reduced-motion: reduce)" srcset="./images/how-it-works.png"><img src="./images/how-it-works.gif" alt="PDFの一節をハイライトしてタグを付けると、タグごとに列があるテーブルが開き、Word にエクスポートできる" width="1000" height="610"></picture>

## テーブルでの作業

### テーブルの上のバー

▶ 動画(英語): [Arrange the table](https://youtu.be/-k7j4ndPsRc?t=252)

よく使う操作は、ページの左上に並んでいます。ウィンドウの幅が狭いときはアイコンだけが表示され、カーソルを合わせると説明が出ます。

* **Columns。** 列の表示/非表示、順序、色を設定する。
* **Filter。** すべての文献、ノートまたはハイライトのある文献のみ、ない文献のみの表示を切り替える。現在の選択にはチェックが付きます。
* **Sort。** 文献を並べ替える。
* **Export。** テーブルをファイルに保存する。
* **Reload。** テーブルを読み込み直す。新しいハイライト、ノート、タグなど、テーブルにまだ表示されていない変更が Zotero にあると、ボタンが青くなります。
* **Settings。** Ze Notes の設定を開く。

これらは、ほかの操作と一緒に見出しのコンテキストメニューにもあります。

### 操作

* **表示中の文献。** ノートもハイライトもない文献は、最初は表示されません。タイトルの横に「9 of 12 papers」のように表示され、クリックするとすべて表示し、もう一度クリックすると元に戻ります。文献に属さず、コレクションに直接保存したノートは、行には表示されますが、数には含まれません。
* **列のリサイズ。** 列の右端にカーソルを合わせてサイズを変更します。
* **列の一括リサイズ。** 列見出しの右端にカーソルを合わせると、すべての列をまとめてリサイズできます。
* **列の並べ替え。** 列見出しをドラッグ&ドロップして並べ替えられます。バーまたは見出しのコンテキストメニューの「Columns」でも同じことができます: ダイアログが開き、要素をドラッグするか矢印で移動できます。目のアイコンをクリックすると列の表示/非表示を切り替えられます。「Show all」と「Hide all」ボタンは全列に一括で適用されます。変更はダイアログを閉じると表に反映されます。
* **テーブルの並べ替え。** バーの「Sort」をクリックするか、見出しのコンテキストメニューから選びます。「Sort by」で列と昇順(Ascending)/降順(Descending)を選び、値が同じ文献の順序は「Then by」で選びます。行の順序は矢印で変更できます。「No sort」はすべての並べ替えを解除します。ダイアログを閉じると表が並べ替えられます。

### コンテキストメニュー

テーブルのそのほかの操作は、2つのコンテキストメニューから実行します。

**セルのコンテキストメニュー**(セルを右クリック):

* エントリの表示、注釈の表示、添付ファイル(PDF、HTML、画像)を開く
* ノートまたは注釈コメントの編集、新しいノートの作成、ノートの削除
* Google または DeepL での翻訳
* セル、行、列、テーブルについてのAIへの質問、AIプロンプトの実行、「AI data settings」ダイアログ
* 注釈画像とノート画像のOCR
* エクスポート、列または行の非表示、ページの再読み込み、設定を開く

**見出しのコンテキストメニュー**(列見出しを右クリック):

* **Filter data。** すべて表示、ノートまたはハイライトのあるもの、ないもの。
* **Namespaces / Subcollections。** 表示する名前空間と、サブコレクションの表示方法を選ぶ。
* **Show columns / Show rows / Hide column。** 非表示にした列や行を戻す、現在の列を非表示にする。
* **Columns ... / Sort ...** 後述のダイアログを開く。
* **Merge duplicates ...** 下記の重複統合ウィンドウを開く。
* **Ask AI。** 列またはテーブルについてAIに質問する。
* **Reset default widths。** 元の列幅に戻す。
* エクスポート、Dropbox のアップロード/ダウンロード、ページ内検索、ページの再読み込み、設定を開く。

### コメントの部分(パート)

▶ 動画(英語): [Comments in parts](https://youtu.be/iYhULAOvECs?t=38)

コメントやノートは、いくつかの部分に分けられます。部分の名前を二重の角かっこで囲み、その下に本文を書きます。

```
他の文献と比較する。
[[Summary]]
無償の学校も、家族にとっては無償ではない。
[[Question]]
2人目の教師の給料は誰が払うのか。
```

テーブルでは、部分の名前が小さな見出しになります。エクスポートするときは、ファイルに入れる部分を選べます。翻訳、画像から読み取ったテキスト、AIの回答も、同じように部分として追加されます。

### ショートカット

| ショートカット | 操作 |
|----------|--------|
| Ctrl+F | 検索バーを開く |
| Enter / F3 | 次の一致へ |
| Shift+Enter / Shift+F3 | 前の一致へ |
| Escape | 検索バーを閉じる |
| Ctrl+Plus | ズームイン |
| Ctrl+Minus | ズームアウト |

Mac では Ctrl の代わりに Cmd を使います。

## 大きなレビュー

### Subcollections(サブコレクション)

▶ 動画(英語): [Several folders in one table](https://youtu.be/iYhULAOvECs?t=79)

テーブルには、コレクションとその中のコレクションの文献が表示されます。表示方法は「Display」で選びます。

* **Together。** 1つの一覧にまとめる。
* **Sections。** サブコレクションごとに、文献の上に見出しを付ける。
* **Tabs。** 「All」の後に、サブコレクションごとのタブを並べる。すべてのタブが入りきらないときは、両端の矢印ボタンまたはマウスホイールで移動できます。

![サブコレクションごとにタブがあるテーブル](./images/table-tabs.png)

![同じテーブルを Sections で表示したところ](./images/table-sections.png)

対象になるのは1階層目のサブコレクションだけで、表示するものがないサブコレクションは省かれます。2つのサブコレクションに入っている文献は両方に表示されます。表示方法は、見出しコンテキストメニューの「Subcollections」でも変更できます。

**Folders in zip**: Sections または Tabs のとき、文献ごとに1つの文書を入れた zip に、サブコレクションごとのフォルダを作ります。オフの場合は、すべての文書が1つずつ並びます。

![Subcollections の設定: 表示方法と zip のフォルダ](./images/settings-subcollections.png)

### Namespaces(名前空間)

▶ 動画(英語): [Several studies in one library](https://youtu.be/iYhULAOvECs?t=137)

1つのコレクションを複数の研究で使う場合は、タグのコロンの前に研究の名前を付けます(例: `Study1:Results`、`Study2:Definition`)。すると、テーブルで各研究の列をその名前の下にまとめて表示できます。タグ自体は変更されません。

![Study1 と Study2 の列がそれぞれの名前の下にまとめられたテーブル](./images/table-namespaces.png)

| 項目 | 説明 |
|-------|-------------|
| Group columns by namespace | 列のグループ化を有効にする |
| Namespaces | タグの最初のコロンより前の部分の一覧。名前空間として使うものにチェックを入れる。それ以外のタグはコロンも含めてそのまま表示される。鉛筆のアイコンで名前を変更できる。`Study1:Results` と `Study1: Results` のように空白だけが違うタグがあると、「same column twice」と表示されます |
| Header | **Two rows**: 列の上に名前空間を表示。**One row**: 列の名前だけを表示 |
| Headings in zip | 文献ごとに1つの文書を入れた zip で、名前空間を見出し、その列を小見出しにする。Clew のように見出しを使って文書を読み取るプログラムで使う場合はオフのままにしてください |

![Namespaces の設定: グループ化が有効、2つの名前空間を選択、見出しは2行](./images/settings-namespaces.png)

見出しコンテキストメニューの「Namespaces」で、現在のテーブルに表示する名前空間を切り替えられます。

### Merge duplicates(重複の統合)

▶ 動画(英語): [Papers that you have twice](https://youtu.be/iYhULAOvECs?t=203)

コレクションを右クリックして「Merge duplicates…」を選ぶか、テーブルの見出しのコンテキストメニューから開きます。そのコレクション(サブコレクションを含む)の文献のうち、ライブラリに複数あるものが一覧表示されます。

* **Ready to merge。** 項目の内容に違いがなく、PDF が同じで、ノートやハイライトが一つのコピーにしかない文献です。統合しないもののチェックを外し、残りをまとめて統合します。
* **To look at。** 文献を開いてコピーを比較します。残すコピーと正しい内容を選び、それぞれのノートとハイライトを確認できます。別の文献であるコピーはチェックを外してください。

ノート、ハイライト、タグ、コレクションは残すコピーに移り、残すコピーに欠けている内容も補われます。ほかのコピーは Zotero のゴミ箱に移動します。Zotero に「編集 → 元に戻す」がある場合は、直前の統合を取り消せます。統合できるのは同じアイテムタイプのコピーだけです。

## 翻訳と画像の文字

### Translation(翻訳)

▶ 動画(英語): [Translate a quote](https://youtu.be/iYhULAOvECs?t=285)

| 項目 | 説明 |
|-------|-------------|
| Language | 翻訳先の言語。選ぶまでは英語 |
| DeepL API key | DeepL を使うために必要 |
| Google translate API key | 任意の Cloud Translation API キー |

Google 翻訳はキーなしで動作します。Cloud Translation API キーを指定すると Ze Notes はそれを使用し、指定がなければ無料エンドポイントにフォールバックします。DeepL はキーがないと動作しません。

翻訳の操作は、テーブルのコンテキストメニューと PDF リーダーにあります。

![Translation の設定: 言語と2つの API キー](./images/settings-translation.png)

### PDFリーダーで

一部の操作は、Zotero の PDF リーダー内で、ハイライトしたテキストのコンテキストメニューから直接実行できます。

- ハイライトを Google または DeepL で翻訳する
- OpenAI、または「My AIs」に別の名前で追加したAIで、ハイライトに対してAIプロンプトを実行する

結果は、どのサービスが生成したかを示す `[[Title]]` マーカー付きで注釈コメントに追記されます。

ページを右クリックすると「Ze-Notes → Reading pass…」もあります。[Reading pass](#reading-passaiによる通読) を参照してください。

### Tesseract

▶ 動画(英語): [Read the text in a picture](https://youtu.be/iYhULAOvECs?t=347)、[Correct it with an AI](https://youtu.be/FKo5hb5EwC0?t=252)

Tesseract は光学文字認識(OCR)のためのプログラムです。マシンにインストールされていれば、Ze Notes は注釈やノート内の画像をテキストに変換でき、注釈画像とノート画像のコンテキストメニューにOCRの操作が表示されます。

Tesseract のダウンロードは [https://tesseract-ocr.github.io/tessdoc/Downloads.html](https://tesseract-ocr.github.io/tessdoc/Downloads.html) を参照してください。見つからない場合は、設定画面にその旨が表示されます。ページ上で複数行に分かれた文は、1行につなげられます。

| 項目 | 説明 |
|-------|-------------|
| Language | 利用可能な言語リストから選ぶ認識言語。選ぶまでは英語 |
| Executable path | Tesseract をカスタムの場所にインストールした場合のみ必要(例: `C:\Program Files\Tesseract-OCR\tesseract.exe`)。Ze Notes は Windows、Linux、macOS の標準的な場所から実行ファイルを探します |
| Correction AI Model | 任意。OCR の出力を設定済みのAIに通し、テキストの言語と構造を保ったまま認識エラーを修正します。読み取ったテキストはこのAIの提供会社に送られますが、画像は送られません。AIは画像を見ていないので、結果を画像と見比べてください |

![Tesseract の設定: 言語、実行ファイルのパス、補正用AIモデル](./images/settings-tesseract.png)

## AIに質問

### My AIs(使用するAI)

▶ 動画(英語): [Before you start: the key, and adding an AI](https://youtu.be/FKo5hb5EwC0?t=23)

Ze Notes で使えるAIの一覧です。OpenAI、Gemini、DeepSeek、Claude のほか、自分で設定した任意のサービスを使えます。ここにあるAIは、[Ask AI](#ask-aiaiに質問する)、[メニューからのプロンプト](#メニューからのプロンプト)、[Reading pass](#reading-passaiによる通読) で使われます。

![My AIs: 3つのAIの名前、サービス、モデルの表と「Add an AI」ボタン](./images/settings-my-ais.png)

追加するには、「Add an AI」をクリックしてサービスを選び、そのサービスのアカウントで発行した API キーを貼り付け、モデルを選んで「Add」をクリックします。各行には「Edit」と「Delete」があります。すでに表にあるAIへの変更は、入力するとそのまま保存されます。

* **同じサービスのAIを複数使う。** 同じサービスを別の名前(例:「Claude, one sentence」)でもう一度追加し、モデルやプロンプトを変えることができます。キーは共通なので、入力は一度だけです。
* **Use。** チェックを入れたAIは、メニューと Reading pass に表示されます。各サービスの最初のAIは、使える状態になると自動的に表示されます。それ以外のAIは、テーブルのメニューに最大20件まで表示されます。
* **足りないもの** は行に表示されます(「no key」はキーなし、「no model」はモデルなし)。

| 項目 | 説明 |
|-------|-------------|
| Service | OpenAI、Gemini、DeepSeek、Claude、または Custom |
| Name | メニューに表示される名前。後から変更できない |
| API key | サービスのアカウントで発行する(「Get a key」で発行ページが開く)。ChatGPT Plus や Claude Pro などの定額プランは API キーではない。利用料金はサービスから請求されるため、そちらで支出上限を設定してください。無料の Gemini キーでは、送ったテキストが Google の製品の改善に使われることがあります |
| Model | キーを入力すると、サービスから一覧が読み込まれる。読み込まれない場合はキーを確認する。「Type a name ...」で一覧にないモデルを入力できる。OpenAI の場合や、既定のモデルが提供されなくなった場合は、一覧から選ぶ |
| Longest answer | 回答の長さの上限(トークン数。英語では2語で約3トークン)。回答前にモデルが考える分も含まれ、上限に達した回答は途中で切れる。OpenAI と Claude のみ |
| System message | アシスタントの役割 |
| User prompt | テーブルから送られるデータをどう処理するか |

「System message」と「User prompt」は空のままでもかまいません。その場合に使われる文章が灰色で表示されます。

#### その他のサービス(Custom)

サービスに「Custom」を選ぶと、リクエスト自体を自分で記述できます。次の3つの項目が加わります。

* **URL。** サービスのアドレス。
* **Options。** 送信する内容。サービスのドキュメントに従って JSON で書きます。`${apikey}`、`${model}`、`${systemmessage}`、`${userprompt}` はフォームの項目の値に、`${data}` はテーブルから送る内容に置き換えられます。
* **Format。** 返ってきたデータのどこに回答があるかを示す JavaScript の関数。返信全体を受け取り、リストを返します。使われるのはリストの最初の要素です。

![サービスに Custom を選んだ、新しいAIのフォーム](./images/settings-my-ais-custom.png)

OpenAI と同じ形式のリクエストを受け付けるサービスで動作する値の例です。お使いのサービスに合わせて調整してください。

*Options*
```
{
  "method": "POST",
  "headers": {
    "Authorization": "Bearer ${apikey}",
    "Content-Type": "application/json"
  },
  "body": {
    "model": "${model}",
    "messages": [
      { "role": "system", "content": "${systemmessage}" },
      { "role": "user", "content": "${userprompt}" },
      { "role": "user", "content": "${data}" }
    ]
  }
}
```

*Format*
```
(data) => {
  return data.choices.map(function(e) {
      return e.message.content;
  });
};
```

### Ask AI(AIに質問する)

▶ 動画(英語): [Ask AI](https://youtu.be/FKo5hb5EwC0?t=132)

テーブル全体、またはその一部についてAIに質問できます。テーブルの右上の「Ask AI」ボタンを押すと、横にパネルが開きます。先に [My AIs](#my-ais使用するai) でAIを1つ以上設定しておく必要があります。

![テーブルの横に開いた Ask AI のパネル: 2つの列が選択され、回答には出典を示す番号が付いている](./images/ask-ai.png)

1. **質問の対象を選びます。** テーブルの中で、列やサブコレクションの見出し、文献の左端の帯、セルの「+」、またはテーブル全体を表す左上の角をクリックします。Ctrl + クリックで1つ追加、Shift + クリックで間のものをすべて選択、Esc で選択を解除します。文字列を選択して「Ask about this text」をクリックするか、右クリックして「Ask AI」を選ぶこともできます。
2. **送信量を確認します。** 送信されるテキストのおおよその量がパネルに表示されます。画像は送信されません。非表示の文献と列は、「With hidden papers and columns」にチェックを入れない限り含まれません。
3. **質問を書いて** Enter を押します。「Ready questions…」には、設定に書いたプロンプトが並びます。

回答の中の番号は出典です。クリックすると、テーブルの中の該当するハイライトやノートが表示されます。AIは間違えることがあるので、確認してください。

回答の下の操作:

* **Copy。** 回答を出典とともにコピーします。
* **Save as note。** 回答を文献またはコレクションのノートとして Zotero に保存します。選んだタグの列に表示されます。番号はリンクです。表の中でクリックすると、そのハイライトやノートが表に示されます。Zotero のほかの場所では、PDF のハイライトの場所を開くか、ノートや文献を選択します。設定「Links in notes」で、表からも Zotero で開くようにできます。
* **Ask again。** 下で選んだAIに、同じ質問をもう一度送ります。最初の回答は残ります。
* **(i)。** AI、モデル、日時、実際に送信した内容を表示します。

回答を待っている間にタブを閉じても、回答はチャットに保存されます。パネルの上部のボタンで、新しいチャットの開始、このテーブルのチャットの一覧表示、Markdown へのエクスポートができます。

### Reading pass(AIによる通読)

▶ 動画(英語): [Reading pass](https://youtu.be/FKo5hb5EwC0?t=294)

AIが PDF を読み、ハイライトする箇所を、列と短いコメントを付けて提案します。保存するまで、Zotero には何も追加されません。

* **1つの文献。** PDF を開き、ページを右クリックして「Ze-Notes → Reading pass…」を選びます。
* **複数の文献。** コレクションまたは選択したアイテムを右クリックして「Reading pass…」を選びます。読ませる文献にチェックを入れて「Read」を押し、終わったらそれぞれの「Review」を押します。チェックを入れた PDF のテキストがAIに送信されます。

「Settings」でAI、列、探す内容を指定し、「Read this PDF」を押します。PDF のテキストは、選んだAIに送信されます。

![Reading pass のウィンドウ: 見つかった2つの箇所と、それぞれのページ、列、コメント](./images/reading-pass.png)

提案された引用はすべて PDF の本文と照合され、一字一句同じ文が PDF にないものは保存できません。不要な箇所のチェックを外し、必要に応じて列やコメントを変更して、「Save」を押します。選んだ箇所が PDF のハイライトになり、テーブルに表示されます。結果は毎回保存されるので、後で開き直して、残りを保存したり、ハイライトを削除したりできます。

複数の文献を読ませる場合、Claude、OpenAI、Gemini では半額のバッチ API を使えます。送信ボタンの横の「Half price」にチェックを入れてください。回答は後から届き(Claude と OpenAI は24時間以内、Gemini は48時間以内)、このウィンドウが開いている間に読み込まれます。4週間以内にもう一度開いてください。それを過ぎると、回答は提供会社によって削除されます(Claude は29日後、OpenAI は30日後)。Gemini の無料枠では、半額は使えません。

### AI programs (MCP)(AIプログラムとの接続)

▶ 動画(英語): [AI programs](https://youtu.be/FKo5hb5EwC0?t=422)

Claude Code のような、コンピュータ上のAIプログラムが、許可したコレクションの文献を読み、ハイライト、新しい文献、文献情報の修正を提案できるようにします。接続には、AIプログラムが他のソフトウェアを使うための共通の方式である MCP を使います。初期状態ではオフで、追加するまでどのコレクションも許可されていません。

プログラムは、読み取った内容(文献の本文、ハイライト、ノート)をAIの提供元に送信することがあります。送信されてもよいコレクションだけを許可してください。

![AIプログラムの設定: 許可したコレクション、各スイッチ、接続するプログラム、アドレス、トークン、ステータス](./images/settings-mcp.png)

プログラムを接続するには:

1. 「Let AI programs connect」にチェックを入れます。
2. 「Collections allowed」でコレクションを選び、「Add」をクリックします。
3. 「Connect a program」でプログラム(Claude Code、Codex、Gemini CLI、VS Code、Cursor、LM Studio)を選び、「Copy」をクリックします。一度だけ実行するコマンド、またはプログラムの設定ファイルに書くテキストがコピーされます。

それ以外のプログラムでは、アドレス(「Streamable HTTP」方式の MCP サーバー)とトークンを使ってください。

| 項目 | 説明 |
|-------|-------------|
| Let AI programs connect | サーバーを起動または停止する。待ち受けるのは自分のコンピュータのみ |
| Collections allowed | プログラムが読めるのは、これらのコレクションとその中のコレクションだけ |
| List whole library | マイ・ライブラリ全体を検索し、各文献の書誌情報を見られるようにする。PDF、ノート、ハイライトは見られない |
| Highlight without review | オン: 提案された箇所がすぐに PDF にハイライトされ、プログラムは自分が送ったハイライトを別の列に移し、ページ番号を直せる。オフ: [Reading pass](#reading-passaiによる通読) のウィンドウで確認を待つ |
| Add and organise | 許可したコレクションの中で、文献、PDF、サブコレクションを追加し、文献を移動できるようにする。すぐに反映され、追加された文献には「added by AI」のタグが付く。削除されるものはない |
| Correct references | 文献情報の修正を、出典を付けて提案できるようにする。[確認](#corrections修正の確認) するまで反映されない |
| Correct outside these collections | マイ・ライブラリのすべての文献について同じことを許可する。「Correct references」と「List whole library」が必要 |
| Corrections | 確認待ちの修正の数。「Review」でウィンドウを開く |
| Keep AI answers in a collection | 「Ask AI」の回答と、承認した修正を、コレクション「Ze-Notes AI」のアイテムとしても保存する。このコレクションはライブラリの他の部分と同じように同期される。AIプログラム、ブラウザブリッジ、Dropbox での共有の対象にはならない |
| Attach the data sent | 保存する回答に、実際に送信したテキストのファイルも添付する |
| Earlier answers | 以前に受け取った回答もコレクションに入れる |
| Connect a program | プログラムに必要な内容をコピーする。トークンが含まれる |
| Address、Port | その他のプログラム用。ポートの初期値は 23121 |
| Token | パスワードと同じように扱う秘密の値。「Regenerate」を押すと、接続済みのプログラムは切断される |
| Status | サーバーが動作中かどうかと、使用中のポート |

プログラムに提供される機能の詳細は、[こちらのファイル](https://github.com/frianasoa/Ze-Notes/blob/main/src/Core/Mcp/API.md)(英語)を参照してください。

### Corrections(修正の確認)

▶ 動画(英語): [Correct references](https://youtu.be/FKo5hb5EwC0?t=468)

「Correct references」を許可したAIプログラムの提案がここに届きます。「ツール → Ze Notes → Corrections…」、または設定の「Review」から開きます。

![Corrections のウィンドウ: 2つの項目の、現在の値、提案された値、出典](./images/corrections.png)

各行に、現在の値、提案された値、その根拠となる出典が表示されます。出典を開いて確認し、「Accept」(承認)または「Refuse」(拒否)を押してください。文献が変更されるのは承認したときだけで、「corrected by AI」のタグが付きます。承認した修正は、その後に値が変更されていなければ、「Done」から元に戻せます。

### メニューからのプロンプト

これは以前からある方法で、いずれ [Ask AI](#ask-aiaiに質問する) に置き換えられる予定です。テーブルのコンテキストメニューからも、AIの「User prompt」をセル、行、列、テーブル全体、またはセル内の選択部分に対して実行できます。ノートと注釈では、ノート、注釈コメント、注釈引用、またはそれらの選択部分を対象にすることもできます。

コンテキストメニューのAI操作の隣にある「AI data settings」を開くと、送信するデータの範囲を選ぶダイアログが表示されます: 引用、出典、著者、および個々のタグ・注釈パートで、「Check all」で一括切り替えできます。選択内容はコレクションごとに保存され、「Ask AI」でもノートとコメントの各部分について適用されます。

### API keys(APIキー)

API キーとトークンは、このコンピュータの自分のアカウントだけが読み取れる形で保存されます。「Protection」に、この保護が有効かどうかが表示されます。以前のバージョンで保存したキーがある場合は、「Protect my keys now」で保護できます。

保護されたキーは、Zotero のプロファイルを別のコンピュータに移しても、古い Ze Notes に戻しても使えません。その場合はもう一度入力してください。

## 保存と共有

### Export(エクスポート)

▶ 動画(英語): [Export the table](https://youtu.be/-k7j4ndPsRc?t=340)

テーブルの上のバーの「Export」をクリックするか、見出しまたはセルのコンテキストメニューから選びます。まずファイルの種類を選びます: Word、Excel、ウェブページ、文献ごとに1つのWordファイル(zip)、旧形式のExcel、Markdown。Wordとウェブページには画像も入ります。Excelはテキストのみです。次に、2つのタブでファイルに入れる内容を選びます。

* **What goes in the file。** 引用、その出典、ノートとコメントの各部分から、含めるものを選びます。各行の横の (i) に説明があります。
* **Advanced settings。** セルの色、ハイライト、アイコン、ノートとハイライトの見出し、各部分の見出しの削除、空の部分の除外、エクスポートファイルの隣にリンクされたリソース用の保存フォルダを作成するかどうかを設定します。

Wordでは、テーブルはページの幅いっぱいになり、列が4つを超えるとページは横向きになります。大きな画像は列の幅に合わせて縮小されます。ファイルの見た目は画面のテーブルと同じです。設定の「Display」が「Boxes」のときだけ、アイコンと枠が入ります。

「Export」をクリックしてファイル名を指定します。種類は「ファイルの種類」でここでも変更できます。エクスポートが完了するとファイルが開きます。ファイルの種類と入れる内容はコレクションごとに記憶されます。

### Dropbox

▶ 動画(英語): [Send a collection to a co-researcher](https://youtu.be/iYhULAOvECs?t=404)

Dropbox を使うと、コレクションを共同研究者に送れます。そのためには自分の Dropbox アプリが必要です。グループの1人が一度だけ作成します。

1. ファイルを置くアカウントで Dropbox にサインインします。グループの場合は、プロジェクト専用のアカウントをお勧めします。この設定を持つ人は、アプリのファイルを開けるためです。
2. [https://www.dropbox.com/developers/apps](https://www.dropbox.com/developers/apps) を開き、「Create app」、「Scoped access」、「App folder」の順に選び、名前を付けます。
3. 「Permissions」で `files.metadata.read`、`files.content.read`、`files.content.write` にチェックを入れ、確定します。
4. 「Settings」の「Redirect URIs」に次のアドレスを追加します: `http://localhost:23119/zenotes/dropbox`
5. 「App key」を下の「Client ID」に、「App secret」を「Client secret」にコピーします。
6. 初めてコレクションを送るとき、Dropbox のページが開きます。サインインしてアプリを許可し、ページを閉じて、もう一度送ってください。サインインは一度だけで、その後も Ze Notes から使えます。

共同研究者に必要なのは、「Share settings」のファイルだけです。数時間後に、共同研究者にも Dropbox のページが開きます。ファイルを置いたアカウントで一度サインインしてもらってください。

| 項目 | 説明 |
|-------|-------------|
| Client ID | Dropbox アプリの「App key」 |
| Client secret | Dropbox アプリの「App secret」 |
| Refresh token | サインインすると自動入力。ない場合は、数時間後に Dropbox がもう一度サインインを求めます。以前のバージョンでサインインした場合は、次のサインインまで空のままです |
| Access token | 接続手順の中で自動入力 |

「Share settings」行の2つのボタンで、これらの設定を共同研究者と共有できます。

* **Export to file。** Dropbox 設定を暗号化ファイルとして保存します。Dropbox をずっと開けるリフレッシュトークンは含まれません。エクスポート時にパスワードが生成されるので、ファイルとパスワードは別々に共同研究者へ送ってください。
* **Load from file。** 別の Ze Notes からエクスポートされたファイルを読み込みます。エクスポート時に生成されたパスワードが必要です。

クライアントIDとクライアントシークレットを入力すると、テーブルの見出しコンテキストメニューに2つの操作が表示されます。

* **Upload to Dropbox。** 現在のコレクションをノート・添付ファイル・注釈ごとエクスポートして zip 化し、Dropbox にアップロードします。「Send to」には、共同研究者の Zotero ユーザー名かメールアドレスを入力します。これが相手のフォルダの名前になります。ダイアログには添付ファイル数、合計サイズ、推定処理時間が表示され、エクスポート速度のスライダーで調整できます。コンピュータにないファイルがある場合は、残りがアップロードされ、足りないファイルの一覧が表示されます。ファイル名は「Thesis (ABCD1234).zip」のように、コレクション名とそのキーになります。同じコレクションをもう一度アップロードすると置き換えられ、同名の別のコレクションは別のファイルになります。
* **Download from Dropbox。** 自分の Zotero ユーザー名あてに送られたファイルの一覧を、日付とともに表示します。メールアドレスなど別の名前あてに送られた場合は、一覧の上にその名前を入力して「Show」を押します。ファイルをダウンロードすると、その文献がノートとハイライトごと、Zotero で選択中のコレクションに追加されます。受け取るのはコピーで、手元の文献との照合は行われません。2回ダウンロードすると文献も2つずつになります。[「Merge duplicates」](#merge-duplicates重複の統合) で1つに戻せます。

### Browser bridge(ブラウザブリッジ、試験的機能)

▶ 動画(英語): [The browser bridge](https://youtu.be/FKo5hb5EwC0?t=492)

ブラウザブリッジを使うと、[Clew](https://clew.alefa.net/#/p/literature) のような信頼できるウェブページから Ze Notes のテーブルを読み取り、許可した場合は書き込むこともできます。Ze Notes は Zotero の中で小さなサーバーを動かしますが、待ち受けるのは自分のコンピュータ(`127.0.0.1`)のみで、ネットワークには公開されません。ブリッジは初期状態でオフで、「Enable bridge」のチェックを外していれば Ze Notes はブリッジがない場合とまったく同じように動作します。

| 項目 | 説明 |
|-------|-------------|
| Enable bridge | サーバーを起動または停止する。チェックを外すとすべてのアクセスが一度に止まる |
| Port | ローカルのポート番号。初期値は 23120。Zotero 本体のコネクタは 23119 を使用 |
| Pages allowed in | 接続を許可するウェブページ。1行に1つで、完全一致で照合する(例: `https://clew.alefa.net`)。一覧にないページは拒否される。行ごとに下記の権限を設定する |
| Require pairing token | すべてのリクエストに下記のトークンを要求する。ウェブページとして名乗らないローカルスクリプトも接続できるようになる |
| Token | 接続するページに貼り付けるペアリングトークン。「Regenerate」を押すと、ペアリング済みのものはすべて切断される |
| Status | サーバーが動作中かどうかと、使用中のポート |

許可した各ページには5つの権限があります。変更はそのページの次のリクエストから反映されます。

| 権限 | ページにできること |
|------------|----------------------|
| READ | コレクション、テーブル、ノート、注釈とその画像の閲覧、変更のリアルタイムな追跡 |
| ARRANGE | テーブルのレイアウトの変更: 列の非表示と並び順、色、幅、並べ替え。ノートは変更できない |
| WRITE | ノートと注釈コメントの編集、ノートの作成と削除 |
| AI | お使いの API キーと利用枠を使い、この Zotero で AI・翻訳のコマンドを実行する。自動でオンになることはない |
| FILES | 添付ファイル(PDF のみ)のダウンロード |

各ページには必要な権限だけを与えてください。トークンはパスワードと同様に扱い、誤って共有した場合は「Regenerate」をクリックしてください。

![Browser bridge の設定: 有効化スイッチ、ポート、許可した1つのページとその権限、ペアリングトークン、ステータス](./images/settings-bridge.png)

## 設定

### 設定画面を開く

設定は「編集 → 設定」または「ツール → Ze Notes → Show settings」から開きます。同じウィンドウはテーブルの見出しコンテキストメニューからも開けます。

![Ze Notes ペインを開いた Zotero の設定ウィンドウ(Table display から Translation まで)](./images/settings-main-01.png)

項目の横の ⓘ にマウスを重ねると説明が表示されます。設定ウィンドウの並び順は次のとおりです。

* [Table display(テーブル表示)](#table-displayテーブル表示)
* [Namespaces(名前空間)](#namespaces名前空間)
* [Subcollections(サブコレクション)](#subcollectionsサブコレクション)
* [Context menu display(コンテキストメニュー表示)](#context-menu-displayコンテキストメニュー表示)
* [Translation(翻訳)](#translation翻訳)
* [Tesseract](#tesseract)
* [My AIs(使用するAI)](#my-ais使用するai)
* [API keys(APIキー)](#api-keysapiキー)
* [AI programs (MCP)(AIプログラムとの接続)](#ai-programs-mcpaiプログラムとの接続)
* [Browser bridge(ブラウザブリッジ、試験的機能)](#browser-bridgeブラウザブリッジ試験的機能)
* [Dropbox](#dropbox)

### Table display(テーブル表示)

| 項目 | 説明 |
|-------|-------------|
| Display | テーブルでのノートとハイライトの表示方法。**Flat**(デフォルト): それぞれの横に線を付ける。「Older」の **Boxes**: アイコン付きの枠で囲む。**Boxes without icons**: アイコンなしの枠。**Legacy**: 枠なしの、バージョン0に近い表示。以前のバージョンで「Legacy display」または「Hide note/annotation icons」にチェックを入れていた場合は、別の表示を選ぶまでその表示のままです |
| Column names | Zotero 自体のフィールドの列の名前。**Readable, on screen and in Word**(デフォルト): テーブル、メニュー、Word ファイルでは「Book title」「Type」「No notes」のように読みやすい名前を使います。その他のエクスポートと「One Word file per paper」のファイルでは、それを読み込むプログラムのために保存時の名前(`bookTitle`、`itemtype`、`NoTags`)のままにします。**Readable, in all exports**: すべてのエクスポートで読みやすい名前を使います。**As stored**: 以前のバージョンと同じく、どこでも保存時の名前を使います。タグの列の名前は、下の「Untagged column label」も含めて、常にそのままです |
| Highlight opacity | ハイライトされた引用の背景の不透明度 |
| Notes background color | ノートの背景色 |
| Pictures from the web | ノートの画像には、Zotero の中ではなくウェブサイトにあるものがあります。表示するにはテーブルがそのサイトに画像を要求するため、テーブルを開いたことがサイトに伝わる場合があります。**Show when clicked** を選ぶと、クリックするまで画像の代わりにリンクが表示され、エクスポートしたファイルでもリンクになります |
| Links in notes | ノートの中の、ハイライト、ノート、文献へのリンク(ノートとして保存した回答の出典など)の開き方。**Show in the table**(デフォルト): テーブルの中の該当箇所を表示する。**Open in Zotero**: PDF のハイライトの場所を開くか、Zotero でノートや文献を選択する。テーブルに表示されていないものは、常に Zotero で開きます |

**Advanced** の項目:

| 項目 | 説明 |
|-------|-------------|
| Main comment label | メインコメントに使うラベル |
| Untagged column label | タグのないノートと注釈をまとめる列のラベル(デフォルトは「Untagged」) |
| Column prefix | 各列見出しの前に付けるテキスト |
| Column suffix | 各列見出しの後に付けるテキスト |
| Show column sorter | 非表示の列がないときも列ソーターを表示しておく。タグが多いときに便利 |
| Allow duplicate rows | 同じ行を複数回表示できるようにする |

![Table display の設定(Advanced を開いた状態)](./images/settings-table-display.png)

### Context menu display(コンテキストメニュー表示)

コンテキストメニューのフォントサイズを設定できます。

![Context menu display の設定: フォントサイズのスライダー](./images/settings-contextmenu-display.png)

## データとヘルプ

### データの場所

- **ノートと注釈**は従来どおり Zotero 内にあります。Ze Notes はそれらを移動も複製もしません。
- **プラグインの設定**は Zotero とは別の小さな SQLite データベースに保存されます。APIキーや、コレクションごとのテーブル設定(列の順序、非表示の行と列、色、並び順、エクスポートオプション)が含まれます。
- **APIキーとトークン**は、コンピュータが対応していれば、自分のアカウントだけが読み取れる形で保存されます。別のコンピュータではもう一度入力してください。
- **「Ask AI」のチャット**も同じデータベースに保存されます。設定で選ぶと、回答は Zotero のコレクション「Ze-Notes AI」にも保存されます。
- **設定は同期されません。** Zotero データベースの外にあるため、同じ Zotero アカウントでログインしたコンピュータ間でも設定は同期されません。ほかのコンピュータへ書き出して読み込めるのは、[Dropbox の設定](#dropbox)だけです。

### 困ったときは

- **問題の報告:** <https://github.com/frianasoa/Ze-Notes/issues>

問題を報告する際は、Zotero のバージョン、OS、再現手順を併記してください。
