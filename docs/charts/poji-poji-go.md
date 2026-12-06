# POJI POJI GO

- 動画：https://www.youtube.com/watch?v=F0bagOeDMFc
- 曲ID：`poji-poji-go`、収録譜面ID：`poji001`
- 公開難易度：ふつう。かんたん・むずかしいは準備中。
- 原本：更新用の `game-pojigo.mid` を `charts/source/game-POJIGO.mid` として保存しています。
- 変換設定：`charts/source/game-POJIGO.config.json`。
- MIDIの0tickを動画の **3.410秒** に合わせます。冒頭には2拍の休符があり、最初のノーツは動画4.025384秒です。
- MIDIテンポは約195 BPM（195.000195）、途中のテンポ変更はありません。長オシは1.5拍以上です。
- MIDIの795音を変換しました。判定対象は780ノーツ（通常の単オシ738・長オシ7・箱オシ3・DD32）。DDは動画187.409816〜192.179042秒に配置されています。

再生成：

```sh
node scripts/midi-to-chart.mjs charts/source/game-POJIGO.mid charts/source/game-POJIGO.config.json src/charts/poji001.json
```

選曲・お手本プレイ・管理画面の再生確認・ランキング・結果共有には既存の共通機能を使います。ランキングの譜面はビルド時に `api/catalog.json` へ組み込まれます。譜面更新に専用のSQLやFirebaseルール変更は不要です。

mainへのマージ後はGitHub Pagesで収録譜面を試せます。本番へ反映する際は同じコミットの `rhythm-site` 一式を `api/catalog.json`・`.htaccess` とともにFTP更新してください。実動画との同期は公開後に実機で確認します。

新しい譜面の開始位置は収録値の3.410秒です。管理画面で調整して公開すると、その譜面の版に適用されます。
