# 実測難度の導入と運用

本番の通常プレイが完走すると、名前登録やX共有に関係なく、そのプレイの判定件数とサーバーで再計算した基本スコアを保存します。基本スコア得点率は基本スコアを100万点で割った値です。お手本プレイ、管理者試遊、シーク、通常速度からの変更、未完走は収集対象外です。

実測難度は、基本スコアが10万点（得点率10%）を超えた完走を集計します。10万点ちょうどまでの完走も原データには保存し、プレイ数、匿名ID数、分布、到達率、複数曲を遊んだ匿名ID数の計算から除外します。

選曲の「かんたん・ふつう・むずかしい」は譜面を選ぶ項目です。実測難度は別の指標で、公開時には曲カードに ★1.0〜★5.0 を0.5刻みで表示します。今回の運用では算出式の確定まで星を未設定のままにし、本番再開後は収集・分布集計から始めます。

## さくら本番への導入

前提は既存のランキング用MySQL（8.0以上）、PHP 8.2以上とPDO MySQL、既存のFirebase管理者設定です。同じ成功した GitHub Actions 実行から `rhythm-site` と `ranking-setup` を取得し、前回の本番ZIPと公開先のパスを控えます。ビルドに従来の `FIREBASE_WEB_CONFIG` が使われていることも確認します。

1. **DBバックアップ**。さくらのサーバーコントロールパネルで「データベース」から既存のランキングDBの「全体設定」→「phpMyAdminログイン」を開きます。対象DBを選択して「エクスポート」し、全テーブルの構造・データをSQLで保存します。 [さくらのphpMyAdmin手順](https://help.sakura.ad.jp/rs/2189/)
2. **追加SQL**。同じDBの「インポート」で `ranking-setup/004-play-statistics.sql` を実行します。`rhythm_play_statistics`、`rhythm_difficulty_aggregates`、`rhythm_difficulty_settings` の3テーブルを確認します。初回の設定行 `id=1` は `ratings_public=0` です。再インポートしても既存設定は維持されます。初回導入で0以外の場合は、管理画面またはSQLで明示的に0にしてください。
3. **収集ON・公開OFF**。既存の `/home/ACCOUNT/rhythm-private/config.php` を控え、設定配列へ下記の値を追加しFTPで同じ場所に上書きします。既存のDB接続先、`allowed_origin`、秘密鍵は引き継ぎます。公開のON/OFFはDBの設定行に保存します。
4. **同じビルドをFTP更新**。`rhythm-site` の中身を従来の `rhythm/` へ転送します。PHPの共通ファイル、API、アセットを置いてからHTMLを更新します。`ranking-setup` のSQLと設定例は公開フォルダーへ転送しません。 [既存のFTP公開手順](sakura-deployment.md)
5. **非公開のまま初期確認**。下記の読み取り確認を行い、通常利用の完走結果が入るまで待ちます。検証目的のプレイ登録や再送は隔離DBで行います。
6. **日次Cron**。下記の手順で登録します。管理画面で件数と集計時刻を確認し、公開OFFのままデータ収集を続けます。

設定例（既存の `return [ … ];` の中に追加）

```php
'statistics_enabled' => true,
'statistics_window_days' => 90,
'statistics_retention_days' => 365,
'statistics_min_plays' => 100,
'statistics_min_anonymous' => 30,
```

## 本番での読み取り確認

- `api/ranking.php?action=status` で `enabled` と `statisticsEnabled` が `true`、`api/difficulty.php` が `{"ok":true,"ratings":[]}` を返すことを確認します。選曲画面では星や集計中の欄が出ません。
- 管理者アカウントで `moderation.html` にログインし、実測難度欄に「収集 ON」「公開 OFF」が表示されることを確認します。Chromeなどの開発者ツールで、通常利用の完走後に `action=statistics` が成功し、ブラウザのサイトデータに匿名IDが保存されていることを確認できます。
- phpMyAdminの「SQL」で下記の読み取りを行います。通常利用が始まった後に件数が増え、保存できたIDの記録が区別されることを確認します。`PRIMARY` が `token_hash` の一意キーになっていることも確認します。再送・同時送信の動作は隔離DBで検証します。

```sql
SELECT COUNT(*) AS plays,
       COUNT(anonymous_hash) AS plays_with_id,
       COUNT(DISTINCT anonymous_hash) AS browser_ids,
       MAX(completed_at) AS last_finish_unix
FROM rhythm_play_statistics;
SHOW INDEX FROM rhythm_play_statistics WHERE Key_name = 'PRIMARY';
```

## さくらの管理画面でCronを設定

1. FTPで `ranking-setup/aggregate-difficulty.php` を `/home/ACCOUNT/rhythm-private/` に転送します。公開先の絶対パスを、FTPの実際のフォルダー構成で確認します。下の例は `www` 直下に `rhythm` がある場合です。
2. サーバーコントロールパネルの「スクリプト」→「CRON設定」→「スケジュールの追加」を開きます。実行コマンド欄に以下を1行で入れ、`ACCOUNT` と公開先フォルダーを置き換えます。PHPのパスはアカウントで利用するPHP 8.2以上のCLI実体に合わせます。SSHを利用できる場合は `/usr/local/bin/php -v` と `/usr/local/bin/php -m` でバージョンと `pdo_mysql` を確認できます。 [さくらのCRON設定手順](https://help.sakura.ad.jp/rs/2242/)

```sh
/usr/local/bin/php /home/ACCOUNT/rhythm-private/aggregate-difficulty.php /home/ACCOUNT/www/rhythm >> /home/ACCOUNT/rhythm-private/difficulty-cron.log 2>&1
```

3. 実行日時は毎日1回とし、例として月・日・曜日を `*`、時を `4`、分を `5` に設定します。ログには集計対象の譜面数、成功時刻（UTC）、失敗時のエラー分類が出ます。個別の成績やIDは出ません。
4. 初回実行後にログを読み、管理画面の集計期間・最終更新日時・件数を確認します。二重実行はDBのロックで防ぎます。再実行はその時点の記録から集計を作り直すため、件数の加算は起きません。

既存環境に10%の足切りを反映するには、`ranking-setup/aggregate-difficulty.php` を手順1と同じ場所にFTPで上書きします。次のCron実行から、保存済みの完走も含めて集計期間内を再計算します。この変更に追加SQLやCron設定変更は不要です。

独自構成でWeb側が `RHYTHM_CONFIG_PATH` を使う場合は、CronコマンドでもPHPの前に `env RHYTHM_CONFIG_PATH=/home/ACCOUNT/rhythm-private/config.php` を指定してください。Cronは収集設定や公開設定に関係なく、期限切れの削除と分布の更新を行います。

## 管理者の確認と公開操作

- ランキング管理で対象の曲・難易度を選びます。譜面ハッシュとルール版ごとに、有効プレイ数、匿名ID数、IDなしの件数、得点率の分布と中央値、90%・95%到達率を確認できます。別の曲も遊んだ匿名ID数は、同じ期間・ルールで2曲以上を完走したIDのうち、その譜面にも記録がある数です。
- 初期の目安は1譜面100プレイ・30匿名IDです。ブラウザをまたぐ同一人物は判別できないため、匿名ID数は人数の推定値として扱います。分布と到達率はプレイ単位で、繰り返しプレイも各1件です。
- 実力差の補正、各ブラウザの代表記録、星の換算と安定性の基準は、実測データの確認後に決定します。候補欄は現在「未算出」です。集計方式は `aggregation_version`、将来の星の算出方式は `rating_method_version` で区別します。将来の候補は `candidate_stars_x2` に整数2〜10で保存します。
- 切り替えは「実測難度を公開」から行い、全曲に適用します。ONの場合は、候補と算出版があり暫定基準を満たす譜面のみが公開対象です。選曲画面では現在の収録譜面と開始位置に一致する星を表示します。OFFに戻すと、次の一般向けAPI取得から星が消えます。収集、集計、既存データは引き続き利用できます。

## 保存期間と削除

ブラウザ内の匿名IDには暗号学的乱数を使い、DBには秘密鍵付きのHMACだけを保存します。既存の非公開 `rhythm-private/rate-limit.key`（専用キーを設定済みならその設定値）を引き継いでください。キーの変更やブラウザのサイトデータ削除後は、以降の結果を以前のIDに関連付けられません。DBの統計には名前、メール、指紋情報、IPアドレスを保存しません。ブラウザに保存できなかったプレイはIDなしとして集計します。既存ランキングや共有の記録を統計へさかのぼって取り込みません。

日次Cronで保存期間を超えた原データを削除し、直近の集計期間の結果へ差し替えます。初期値は原データ365日、集計90日です。バックアップ内に残る統計データも保管期限を管理し、役目を終えたバックアップは削除してください。

期間を指定して手動削除する場合は、公開OFFにして対象期間をバックアップし、phpMyAdminで `rhythm_play_statistics` の `completed_at`（Unix秒）を条件に対象を `SELECT COUNT(*)` で確認してから、同じ条件で削除します。その後にCronを走らせ、分布を更新します。プレイトークンがまだ有効な直近2時間の削除は、新規収集を停止して有効期限が過ぎてから行います。

## 問題が起きた場合

1. 表示だけを止めるには管理画面で公開をOFFにします。管理画面が使えない場合は、phpMyAdminで `UPDATE rhythm_difficulty_settings SET ratings_public=0 WHERE id=1;` を実行します。一般向けAPIが空に戻ったことを確認します。
2. 収集だけを止めるには非公開の `config.php` で `statistics_enabled` を `false` にします。Cronの負荷やエラーが原因なら、さくらのCRON設定で該当する1件を停止します。Cronを止めている間は保存期限を超えたデータの削除も止まります。
3. サイトを戻す場合は前回の本番ZIPのHTML・アセット・PHP・カタログをまとめてFTPで戻します。追加テーブルと既存のランキング・共有テーブルは保持します。旧ビルドに含まれない難度APIを公開先から外す場合は、先に公開OFFを確認します。

## 隔離環境での検証

`npm run build` の後に `npm run test:ranking` を実行します。専用のPHP/MySQLコンテナ内で、同一トークンの再送・同時送信、0点、認証、保存期限、算出前のNULL、譜面更新時の分離を確認します。本番では未設定の候補を隔離DBにだけ用意し、十分なデータがあっても初期OFFではAPIが空であることと、ONからOFFに戻した後もプレイ収集が続くことを検証します。 `npm run test:public` と `npm run test:pages` でそれぞれ公開ビルドの表示・完走送信と、PagesでPHPへ送信しないことを確認できます。
