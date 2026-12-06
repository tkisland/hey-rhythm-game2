# 夜空ウィズユー

- 動画：https://www.youtube.com/watch?v=5Z6C4Zhbkl0
- 曲ID：`yozora-with-you`、収録譜面ID：`yozora001`
- 公開難易度：ふつう。かんたん・むずかしいは準備中。
- 原本：更新用の `game-yozorawithyou.mid` を `charts/source/game-YOZORAWITHYOU.mid` に保存しています。
- 変換設定：`charts/source/game-YOZORAWITHYOU.config.json`。MIDIの0tickを動画の **3.5秒（仮）** に合わせ、最初のノーツも3.5秒です。
- MIDIテンポは200 BPM固定。長オシは1.5拍以上。低い音がピンク側です。
- MIDIの506音を505個のマーカーに変換しました。判定対象は500ノーツ（単オシ472・長オシ22・箱オシ1・DD4・オシ変1）。最後のノーツは動画220.7秒です。
- DDは動画85.7・86.0・88.1・88.4秒です。オシ変は動画100.7〜107.9秒で、104.0秒にピンクから黄緑へ移動します。

再生成：

```sh
node scripts/midi-to-chart.mjs charts/source/game-YOZORAWITHYOU.mid charts/source/game-YOZORAWITHYOU.config.json src/charts/yozora001.json
```

選曲・お手本プレイ・管理画面の再生確認・ランキング・結果共有に収録譜面を使います。ランキング用の譜面・ハッシュはビルド時に `api/catalog.json` に組み込まれます。専用SQL・Firebaseルールの追加は不要です。

mainへのマージ後はGitHub Pagesで確認できます。本番サイトへは同じビルドの `rhythm-site` 全体を `api/catalog.json`・`.htaccess` を含めてFTP更新してください。開始位置は仮指定のため、実動画との同期を実機で確認し、必要なら管理者画面の開始位置調整で合わせてください。

新しい譜面の開始位置は収録値の3.5秒です。管理画面で調整して公開すると、その譜面の版に適用されます。
