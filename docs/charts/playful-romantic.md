# PLAYFUL ROMANTIC

- 動画：https://www.youtube.com/watch?v=94DtjMOtbP4
- 曲ID：`playful-romantic`、収録譜面ID：`playful001`
- 公開難易度：ふつう。かんたん・むずかしいは準備中。
- 原本：`game-PLAYFUL2.mid` を `charts/source/game-PLAYFUL.mid` に保存しています。
- 変換設定：`charts/source/game-PLAYFUL.config.json`
- MIDIの0tickを動画の **1.18秒** に合わせます。長オシは1.5拍以上です。
- MIDIのテンポトラックを保持し、約98 → 195 → 196 BPM。変化時刻は動画の10.975904秒・19.591280秒です。
- 入力576音から567件の譜面データを生成します。判定対象は547ノーツ（通常の単オシ514・長オシ23・箱オシ4・DD3・オシ変3）です。
- 更新版では動画20〜24秒付近の単オシの配置と、冒頭4本、56秒付近、160〜169秒付近の長オシを調整しています。
- 未割り当て番号の追加や、楽曲固有の音程置換はありません。

再生成：

```sh
node scripts/midi-to-chart.mjs charts/source/game-PLAYFUL.mid charts/source/game-PLAYFUL.config.json src/charts/playful001.json
```

新しい譜面はビルド時に `api/catalog.json` へ組み込まれます。ランキングは譜面のハッシュで分かれるため、更新後の譜面は新しいボードを使い、更新前の記録はDBに残ります。

ビルドが完了した同一の `rhythm-site` 一式をFTPで `/rhythm/` へ更新します。HTML・JSと `api/catalog.json` を同じビルドから更新し、ページを再読み込みしてください。実際の動画との同期は、反映後に実機で確認してください。
