# SongLens

[한국어](README.md) · [English](README.en.md) · [日本語](README.ja.md) · [Français](README.fr.md)

Windows や macOS で再生中の曲をショートカットで検索できます。ブラウザやゲームを開いたままクイックパネルを呼び出し、曲名とアーティスト名を確認・コピーしたり、曲のページを開いたりできます。アプリの表示言語は韓国語です。

## はじめに

**Windows 10・11（x64）**　[最新リリース](https://github.com/PIXELHIZE/SongLens/releases/latest)から Windows 版の実行ファイルをダウンロードし、普段使うフォルダーに置いて一度起動します。音楽を再生し、`Ctrl+Shift+Space` を押してください。次回のサインインからシステムトレイで待機します。自動起動は **설정 → Windows 로그인 시 자동 시작** で解除できます。実行ファイルを移動したら、新しい場所で一度起動してください。

**macOS 15 以降**　[最新リリース](https://github.com/PIXELHIZE/SongLens/releases/latest)から、Apple シリコン搭載 Mac は末尾が `macOS-arm64.zip`、Intel 搭載 Mac は `macOS-x64.zip` のファイルを選びます。チップの種類は Apple メニューの「この Mac について」で確認できます。展開後、**SongLens.app** を「アプリケーション」フォルダに移して開きます。Mac 版は Apple の公証を受けていません。初回起動がブロックされた場合は「システム設定 → プライバシーとセキュリティ」で対象のアプリを確認して開いてください。

音楽を再生して `Control+Shift+Space` を押し、初回検索時に SongLens による**システムオーディオの録音**を許可します。許可した後も音を検出できない場合は、メニューバーからアプリを終了して開き直してください。

## ショートカット

| Windows | macOS | 操作 |
| --- | --- | --- |
| `Alt+Space` | `Option+Space` | クイックパネルを表示・非表示 |
| `Ctrl+Shift+Space` | `Control+Shift+Space` | パネルを開いてすぐに検索 |
| `Enter` | `Return` | 検索画面で検索を開始・キャンセル |
| `Esc` | `Esc` | パネルを閉じる、または設定から戻る |

パネルの上部をドラッグすると移動できます。グローバルショートカットはメインウィンドウの設定で変更できます。

## 曲を特定する仕組み

再生音から音響指紋を作成し、Shazam に照会します。短い区間で一致しない場合は、続く区間も使って検索します。ライブやカバーなどで音源が一致しないときは、多言語対応の Whisper が端末上で歌詞を書き起こし、Apple Music で見つけた候補を LRCLIB の歌詞と照合します。それでも見つからなければ、新しい区間でもう一度試します。

日本語の歌詞は日本のカタログから検索し、漢字と仮名の読みも照合します。同じ歌詞を歌う複数のアーティストを区別できないときは、曲名のみを表示します。

## 歌詞モデルとデータの取り扱い

初めて歌詞検索を使うときに、約 574 MB の Whisper モデルをダウンロードして端末に保存します。設定の **가사로 다시 찾기** で歌詞検索をオフにでき、**가사 인식 언어** で書き起こし言語を指定できます。

音声を取り込むのは検索中のみです。Shazam には音響指紋、Apple には短い歌詞の一節、LRCLIB には候補の曲名とアーティスト名を送信します。書き起こしの一時ファイルは処理後に削除します。

## ソースから起動する

Node.js 22.12 以降とインターネット接続が必要です。Windows の書き起こしには [Microsoft Visual C++ x64 ランタイム](https://learn.microsoft.com/ja-jp/cpp/windows/latest-supported-vc-redist)を使用します。Mac では初回にエンジンをビルドするため、Xcode Command Line Tools と CMake を用意してください。

```sh
npm ci
npm start
```

Windows PowerShell では `npm.cmd` も使えます。テストは `npm test`、配布用ビルドは対象の OS で `npm run package:win` または `npm run package:mac` を実行します。出力先は `dist/` です。

## ライセンス

SongLens のソースコードは MIT ライセンスで公開しています。ライブラリとフォントにはそれぞれのライセンスが適用されます。[MIT ライセンス](LICENSE) · [GSAP](https://gsap.com/standard-license/) · [Pretendard](assets/fonts/Pretendard-LICENSE.txt)
