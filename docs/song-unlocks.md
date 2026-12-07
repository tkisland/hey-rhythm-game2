# 累計プレイ数による楽曲解禁

本番の通常プレイを完走し、サーバーで検証した合計点が50万点以上の場合に、全プレーヤー共通の解禁累計に1回加えます。ランキング登録やX共有の操作は不要です。匿名統計と同じ完走判定・プレイトークンを使い、再送は1回にまとめます。リプレイで条件を満たして完走すると新しく1回加わります。お手本プレイ、管理者の試遊、未完走やシーク・速度変更のあるプレイ、GitHub Pagesでのプレイは対象外です。

点数による条件は解禁累計に適用します。実測難度では50万点未満の有効な完走も集計します。条件適用前に加算された累計と、すでに解禁された曲は引き継がれます。

累計と解禁日時はMySQLに保存します。匿名の完走記録を保存期限で削除しても累計は維持されます。開始日時より前に発行したプレイトークン、すでに保存されている完走記録は初期値へ加えません。

## 初回の解禁スケジュール

初期公開は **SUPER MOMMY GIRLS、ビスケットケース、PLAYFUL ROMANTIC、Happy Go Round** の4曲です。累計開始は **2026年12月5日 00:00（日本時間）** に設定します。

各曲は、表の累計プレイ数に到達したときか、予定日の日本時間0時の早い方で解禁します。夜空ウィズユーの25回を起点に、Hey!Yummy!からの回数条件は20回ずつ増えます。

| 曲 | 累計プレイ数 | 公開予定日（日本時間） |
| --- | ---: | --- |
| POJI POJI GO | 10 | 2026-12-10 |
| 夜空ウィズユー | 25 | 2026-12-14 |
| Hey!Yummy! | 45 | 2026-12-18 |
| LOOK!! | 65 | 2026-12-25 |
| BABY BABY BABY | 85 | 2027-01-01 |
| カラフルポップレジスタンス | 105 | 2027-01-15 |
| MAGNET | 125 | 2027-02-01 |

今後の新譜は `schedule` に追加せず、ゲームをFTP更新した時点で通常公開します。既存の7曲だけを段階解禁の対象にした設定を用意しています。 [初回の設定ファイル](../server/setup/song-unlock-plan.php)

条件を変更する場合は、設定ファイルの曲IDごとに `plays` や `date` を編集します。日付は `2026-12-10T00:00:00+09:00` のように秒とタイムゾーンを含めます。一度公開された曲は解禁済みの状態を維持します。

## さくら本番への反映

### 段階解禁がすでに有効な場合

`api/song-unlocks.php` が `enabled: true` を返す状態で、回数と日付を変更する場合は以下の手順です。 [本番の解禁状況API](https://hey.jpn.org/rhythm/api/song-unlocks.php)

1. 下の読み取りSQLでDBに記録された開始日時と解禁済みの曲を確認します。更新するファイルの `starts_at` は、DBに記録された日時に合わせます。
2. 既存の非公開設定を控え、新しい `song-unlock-plan.php` を `rhythm-private/` へFTPで上書きします。 `config.php` にスケジュールを直接書いている場合は、ファイルを置いてから `song_unlocks` を下記の読み込み行に変更します。 [更新用の設定ファイル](../server/setup/song-unlock-plan.php)
3. 解禁状況APIと選曲画面を再読み込みします。新しい条件は待機中の曲に適用され、累計と解禁済みの曲は引き継がれます。回数と日付の更新は、非公開の設定ファイルだけで完了します。

### 初めて段階解禁を有効にする場合

1. スケジュールの変更を含むPRを `main` にマージします。GitHubのリポジトリ変数 `SONG_UNLOCKS` を `true` にします。変数がなければ **Repository variables → New repository variable** から作成します。 [GitHubの変数設定](https://github.com/tkisland/hey-rhythm-game2/settings/variables/actions)
2. **Build site for Sakura FTP** を開き、**Run workflow** でブランチ `main` を選んで実行します。緑のチェックが付いた実行を開き、末尾の **Artifacts** から `rhythm-site` と `ranking-setup` をダウンロードします。 [GitHub Actionsのビルド画面](https://github.com/tkisland/hey-rhythm-game2/actions/workflows/build-site.yml)
3. さくらのphpMyAdminでランキング用DBをバックアップします。 `rhythm_song_unlock_progress`、`rhythm_song_unlocks` が未作成なら、同じDBに `ranking-setup` の `005-song-unlocks.sql` をインポートします。匿名統計を導入済みなら `004-play-statistics.sql` は済んでいます。 [実測難度の導入手順](measured-difficulty.md)
4. `ranking-setup` の `song-unlock-plan.php` を、FTPで非公開の `rhythm-private/` に置きます。同じフォルダーの既存 `config.php` を控え、`return [ … ];` 内の `statistics_enabled` を `true` にし、`song_unlocks` を以下の1行にします。

```php
'song_unlocks' => require __DIR__.'/song-unlock-plan.php',
```

5. `rhythm-site` のZIPを展開し、中身を公開フォルダーの `rhythm/` へFTP転送します。API・アセットを先に、HTMLを最後に更新します。初回の選曲取得で開始日時がDBに記録されるため、公開日をずらす場合は転送前に設定を確認してください。 [FTP公開手順](sakura-deployment.md)
6. 解禁状況APIで `enabled: true` を確認します。完走の蓄積と予定日の到来がまだない初期状態では、`songIds` に最初の4曲、`playCount` に `0`、`remainingPlays` に `10` が出ます。

解禁は完走時や選曲画面の取得時に判定します。実測難度の集計Cronは既存の設定で運用できます。

## 稼働確認

- `api/song-unlocks.php` を開きます。 `enabled` が `true` なら運用モードは有効です。`playCount` は対象となる累計、`songIds` は現在遊べる曲ID、`remainingPlays` は次の回数条件までの残り、`nextReleaseAt` は次の予定日時（Unix秒）です。未解禁曲がすべて解禁されると、残りと予定日時は両方 `null` になります。
- 選曲・検索・ランダムに解禁済みの曲だけが出ることを確認します。「今日の1曲」には、解禁の翌日、日本時間0時から新しい曲を加えます。選曲画面は表示中に解禁状況を約30秒ごとに取得します。
- 選曲画面には「次の曲の解禁まで、みんなであと〇プレイ」と表示します。選曲画面を利用したことがあるブラウザで新たな解禁を検知すると、曲名とプレイリンクを含む「新曲解禁！」のお知らせが一度表示されます。段階解禁された曲には、解禁時刻から7日間、カードに `NEW` が付きます。
- 未解禁曲の `game.html?song=曲ID` を開くと、未解禁の案内が出て選曲へ戻ります。ランキングの曲一覧にも掲載されません。Firebaseで管理者ログインし、管理画面の「譜面の再生確認」では未解禁曲も選べることを確認します。
- 合計50万点以上の有効な完走の前後で `playCount` を確認できます。phpMyAdminからは下記のSQLで累計と解禁日時を読み取れます。閾値到達・再送・日時解禁の試験は隔離DBで実施します。

```sql
SELECT starts_at, play_count FROM rhythm_song_unlock_progress WHERE id=1;
SELECT song_id, unlocked_at FROM rhythm_song_unlocks ORDER BY unlocked_at, song_id;
```

`unlocked_at` の `0` は通常公開の曲で、正の値は段階解禁された時刻（Unix秒）です。

## 切り戻し

解禁機能を一時停止し、すべての収録曲を通常公開に戻す場合は、GitHub変数 `SONG_UNLOCKS` を `false` にして再ビルドし、サイト一式をFTPで更新します。以前の通常公開用ZIPでも切り戻せます。累計と解禁済みの曲はDBに残り、停止中の完走は解禁用の累計には入りません。再開する場合は同じ開始日時を設定した有効版を使います。

`enabled: true` のビルドで選曲に解禁状況のエラーが出た場合は、最初にAPIの応答、PHPエラーログ、非公開設定と2つの追加テーブルを確認します。ビルドが有効なのにAPIが `enabled: false` を返す場合は、FTPに置いたAPIカタログとHTML・JSのビルドを揃えてください。
