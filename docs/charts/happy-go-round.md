# Happy Go Round

- 動画：https://www.youtube.com/watch?v=y5Qz8PcPhYs
- 曲ID：`happy-go-round`、収録譜面ID：`hgr001`
- 公開難易度：ふつう。かんたん・むずかしいは準備中。
- 原本：`game-HAPPYGOROUND2.mid` を `charts/source/game-HAPPYGOROUND.mid` に保存しています。
- 変換設定：`charts/source/game-HAPPYGOROUND.config.json`。
- MIDIの0tickを動画の **1.2秒** に合わせます。長オシは1.5拍以上です。
- MIDIテンポは約220 BPM（220.00022）。途中のテンポ変更はありません。
- 入力709音から703件の保存データを生成します。判定対象は678ノーツ（通常の単オシ661・長オシ10・箱オシ5・オシ変2）です。
- オシ変は黄緑→ピンクと、黄色→紫→赤→白→黄緑→ピンクです。2本目の終点は動画166.745289秒へ短縮されています。動画167.018016秒のピンクの単オシは終点と別の時刻となり、独立した判定対象として残します。
- 更新版の単オシのレーンとタイミングを、既存のMIDI変換ルールで反映しています。

再生成：

```sh
node scripts/midi-to-chart.mjs charts/source/game-HAPPYGOROUND.mid charts/source/game-HAPPYGOROUND.config.json src/charts/hgr001.json
```

新しい譜面はビルド時に `api/catalog.json` へ組み込まれます。ランキングは譜面のハッシュで分かれるため、更新後の譜面は新しいボードを使い、更新前の記録はDBに残ります。

mainへのマージ後はGitHub Pagesで収録譜面を試せます。本番へ反映する際は同じコミットの `rhythm-site` 一式を `api/catalog.json`・`.htaccess` とともにFTP更新してください。実動画との同期は公開後に実機で確認します。

管理者画面から公開したオンライン版がある場合は、そちらが収録版より優先されます。今回は収録版への変更なので、オンライン版も変更する場合は管理者画面へ更新済みJSONを読み込み、試遊後に公開してください。
