# 累計プレイ数による楽曲解禁

本番の通常プレイが完走するたび、全プレーヤー共通の累計に1回加えます。ランキング登録やX共有の操作は不要です。匿名統計と同じ完走判定・プレイトークンを使い、再送は1回にまとめます。リプレイで完走すると新しく1回加わります。お手本プレイ、管理者の試遊、未完走やシーク・速度変更のあるプレイ、GitHub Pagesでのプレイは対象外です。

累計と解禁日時はMySQLに保存します。匿名の完走記録を保存期限で削除しても累計は維持されます。開始日時より前に発行したプレイトークン、すでに保存されている完走記録は初期値へ加えません。

## 初回の解禁スケジュール

初期公開は **SUPER MOMMY GIRLS、ビスケットケース、PLAYFUL ROMANTIC、Happy Go Round** の4曲です。累計開始は **2026年12月5日 00:00（日本時間）** に設定します。

各曲は、表の累計プレイ数に到達したときか、予定日の日本時間0時の早い方で解禁します。前半3曲は少ない回数で開放し、後半4曲は間隔を空けています。

| 曲 | 累計プレイ数 | 公開予定日（日本時間） |
| --- | ---: | --- |
| POJI POJI GO | 10 | 2026-12-07 |
| 夜空ウィズユー | 25 | 2026-12-10 |
| Hey!Yummy! | 50 | 2026-12-14 |
| LOOK!! | 150 | 2026-12-27 |
| BABY BABY BABY | 300 | 2027-01-10 |
| カラフルポップレジスタンス | 500 | 2027-01-24 |
| MAGNET | 800 | 2027-02-07 |

今後の新譜は `schedule` に追加せず、ゲームをFTP更新した時点で通常公開します。既存の7曲だけを段階解禁の対象にした設定を用意しています。 [初回の設定ファイル](../server/setup/song-unlock-plan.php)

条件を変更する場合は、設定ファイルの曲IDごとに `plays` や `date` を編集します。日付は `2026-12-07T00:00:00+09:00` のように秒とタイムゾーンを含めます。一度公開された曲は解禁済みの状態を維持します。

## さくら本番で機能を有効にする

1. phpMyAdminで既存のランキングDBをSQL形式でバックアップします。[既存のFTP公開手順](sakura-deployment.md)
2. 同じDBへ `ranking-setup` の `005-song-unlocks.sql` をインポートします。`rhythm_song_unlock_progress` と `rhythm_song_unlocks` が追加されます。匿名統計の追加SQL `004-play-statistics.sql` と私用の接続設定をすでに導入している構成が前提です。 [実測難度の導入手順](measured-difficulty.md)
3. `ranking-setup` の `song-unlock-plan.php` を、FTPで非公開の `rhythm-private/` に置きます。同じフォルダーにある `config.php` を控え、`return [ … ];` 内で `statistics_enabled` を `true` にし、`song_unlocks` の設定を次の1行にします。

```php
'song_unlocks' => require __DIR__.'/song-unlock-plan.php',
```

4. GitHubの **Settings → Secrets and variables → Actions → Variables** で、リポジトリ変数 `SONG_UNLOCKS` を `true` にします。その後 **Build site for Sakura FTP** を `main` で実行し、成功した実行の `rhythm-site` を取得します。 `SONG_UNLOCKS` が `true` の実行では、解禁を有効にしてブラウザテストを通過したビルドが収録されます。ローカルで作る場合は `VITE_SONG_UNLOCKS=true npm run build` を使います。
5. 同じビルドのAPI・アセット・HTML一式を従来の `rhythm/` にFTP転送し、開いているゲームページを再読み込みします。キャンペーン用のAPIとブラウザ側の動作が同じビルドで揃います。解禁は完走時または選曲画面などの取得時に判定します。既存の難度集計用Cronはその設定で運用できます。

初回の選曲取得で開始日時をDBに記録します。公開日を変更する場合は、有効版をFTPで反映する前に `starts_at` と予定日を確認してください。すでに解禁機能を有効にしている場合は、下の読み取りSQLで既存の開始日時と解禁済みの曲を確認してください。DBに記録した累計の起点は固定です。解禁条件の回数や予定日は、その後も未解禁曲について調整できます。

## 稼働確認

- `api/song-unlocks.php` を開きます。 `enabled` が `true` なら運用モードは有効です。`playCount` は対象となる累計、`songIds` は現在遊べる曲ID、`remainingPlays` は次の回数条件までの残り、`nextReleaseAt` は次の予定日時（Unix秒）です。未解禁曲がすべて解禁されると、残りと予定日時は両方 `null` になります。
- 選曲・検索・ランダムに解禁済みの曲だけが出ることを確認します。「今日の1曲」には、解禁の翌日、日本時間0時から新しい曲を加えます。選曲画面は表示中に解禁状況を約30秒ごとに取得します。
- 段階解禁で遊べるようになった曲には、解禁時刻から7日間、選曲カードに `NEW` を表示します。
- 未解禁曲の `game.html?song=曲ID` を開くと、未解禁の案内が出て選曲へ戻ります。ランキングの曲一覧にも掲載されません。Firebaseで管理者ログインし、管理画面の「譜面の再生確認」では未解禁曲も選べることを確認します。
- 通常利用の完走前後で `playCount` を確認できます。phpMyAdminからは下記のSQLで累計と解禁日時を読み取れます。閾値到達・再送・日時解禁の試験は隔離DBで実施します。

```sql
SELECT starts_at, play_count FROM rhythm_song_unlock_progress WHERE id=1;
SELECT song_id, unlocked_at FROM rhythm_song_unlocks WHERE unlocked_at > 0 ORDER BY unlocked_at;
```

## 切り戻し

解禁機能を一時停止し、すべての収録曲を通常公開に戻す場合は、GitHub変数 `SONG_UNLOCKS` を `false` にして再ビルドし、サイト一式をFTPで更新します。以前の通常公開用ZIPでも切り戻せます。累計と解禁済みの曲はDBに残り、停止中の完走は解禁用の累計には入りません。再開する場合は同じ開始日時を設定した有効版を使います。

`enabled: true` のビルドで選曲に解禁状況のエラーが出た場合は、最初にAPIの応答、PHPエラーログ、非公開設定と2つの追加テーブルを確認します。ビルドが有効なのにAPIが `enabled: false` を返す場合は、FTPに置いたAPIカタログとHTML・JSのビルドを揃えてください。
