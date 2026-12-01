# Happy Go Round

- 動画：https://www.youtube.com/watch?v=y5Qz8PcPhYs
- 曲ID：`happy-go-round`、収録譜面ID：`hgr001`
- 公開難易度：ふつう。かんたん・むずかしいは準備中。
- 原本：更新版の `charts/source/game-HAPPYGOROUND.mid`。
- 変換設定：`charts/source/game-HAPPYGOROUND.config.json`。
- MIDIの0tickを動画の **1.2秒** に合わせます。長オシは1.5拍以上です。
- MIDIテンポは約220 BPM（220.00022）。途中のテンポ変更はありません。
- 入力708音から702件の保存データを生成。箱オシをまとめた判定対象は677ノーツ（通常の単オシ660・長オシ10・箱オシ5・オシ変2）。DDはありません。
- オシ変は黄緑→ピンクと、黄色→紫→赤→白→黄緑→ピンクです。2本目の終点は動画166.745289秒へ短縮されています。動画167.018016秒のピンクの単オシは終点と別の時刻となり、独立した判定対象として残します。
- 今回のファイルでは未割り当て音と紫の重複が解消されており、追加の音程置換・重複除去は行っていません。以前の未完成MIDIや作業用の正規化ファイルは使用しません。

再生成：

```sh
node scripts/midi-to-chart.mjs charts/source/game-HAPPYGOROUND.mid charts/source/game-HAPPYGOROUND.config.json src/charts/hgr001.json
```

選曲・お手本プレイ・管理者エディター・ランキング・結果共有には既存の共通機能を使います。ランキングの譜面はビルド時に `api/catalog.json` へ組み込まれ、初回プレイ時に曲・難易度別のボードが作成されます。今回の曲追加に専用のSQLやFirebaseルール変更は不要です。

mainへのマージ後はGitHub Pagesで収録譜面を試せます。本番へ反映する際は同じコミットの `rhythm-site` 一式を `api/catalog.json`・`.htaccess` とともにFTP更新してください。実動画との同期は公開後に実機で確認します。

管理者画面から公開したオンライン版がある場合は、そちらが収録版より優先されます。今回は収録版への変更なので、オンライン版も変更する場合は管理者画面へ更新済みJSONを読み込み、試遊後に公開してください。
