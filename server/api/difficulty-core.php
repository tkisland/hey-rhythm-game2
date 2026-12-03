<?php
declare(strict_types=1);
require_once __DIR__.'/song-unlocks-core.php';

function rd_config(array $config): array {
    $window=max(1,min(365,(int)($config['statistics_window_days'] ?? 90)));
    return [
        'collectionEnabled'=>($config['statistics_enabled'] ?? false)===true,
        'windowDays'=>$window,
        'retentionDays'=>max($window,min(365,(int)($config['statistics_retention_days'] ?? 365))),
        'minPlays'=>max(1,(int)($config['statistics_min_plays'] ?? 100)),
        'minAnonymous'=>max(1,(int)($config['statistics_min_anonymous'] ?? 30)),
    ];
}

function rd_record(PDO $db,array $config,array $data,array $catalog): array {
    if(($config['statistics_enabled'] ?? false)!==true)return ['collected'=>false];
    $id=$data['anonymousId'] ?? null;
    if($id!==null && (!is_string($id) || !preg_match('/^[a-f0-9]{32}$/D',$id))) {
        rh_error(422,'invalid_anonymous_id','匿名IDの形式を確認できません。');
    }
    $anonymous=$id===null?null:hash_hmac('sha256','difficulty-anonymous-v1:'.$id,rh_rate_key($config));
    $db->beginTransaction();
    try {
        [$tokenHash,$session,$board,$result,$fingerprint]=rh_validated_play($db,$data,false);
        $query=$db->prepare('SELECT result_hash FROM rhythm_play_statistics WHERE token_hash=?');
        $query->execute([$tokenHash]);
        $previous=$query->fetchColumn();
        if($previous!==false) {
            if(!hash_equals($previous,$fingerprint))rh_error(409,'result_changed','このプレイの結果はすでに確定しています。');
        }else{
            rh_match_ranked_play($db,$tokenHash,$data['results']);
            $counts=array_count_values(array_column($data['results'],'judgement'));
            $query=$db->prepare('INSERT INTO rhythm_play_statistics
                (token_hash,board_id,anonymous_hash,result_hash,base_score,perfect_count,great_count,good_count,miss_count,completed_at)
                VALUES (?,?,?,?,?,?,?,?,?,?)');
            $query->execute([$tokenHash,$board['id'],$anonymous,$fingerprint,$result['baseScore'],
                $counts['PERFECT'] ?? 0,$counts['GREAT'] ?? 0,$counts['GOOD'] ?? 0,$counts['MISS'] ?? 0,time()]);
            if(ru_enabled($catalog))ru_update($db,$config,$catalog,[
                'issued_at'=>$session['issued_at'],'song_id'=>$board['song_id'],'score'=>$result['score'],
            ]);
        }
        $db->commit();
        return ['collected'=>true];
    }catch(Throwable $error){
        if($db->inTransaction())$db->rollBack();
        throw $error;
    }
}

function rd_stars(array $row): ?int {
    $value=(int)($row['candidate_stars_x2'] ?? 0);
    return $value>=2 && $value<=10 && (int)($row['rating_method_version'] ?? 0)>0 ? $value : null;
}

function rd_has_sample(array $row,array $settings): bool {
    return (int)$row['play_count'] >= $settings['minPlays'] && (int)$row['anonymous_count'] >= $settings['minAnonymous'];
}

function rd_is_public(PDO $db): bool {
    return (int)$db->query('SELECT ratings_public FROM rhythm_difficulty_settings WHERE id=1')->fetchColumn()===1;
}

function rd_public(PDO $db,array $config): array {
    // Read the switch and candidates in one statement. An OFF committed before
    // this read takes effect without waiting for Cron or expiring a cache.
    $query=$db->prepare('SELECT b.song_id,b.difficulty,b.chart_hash,a.source_hash,a.play_count,a.anonymous_count,a.candidate_stars_x2,a.rating_method_version
        FROM rhythm_difficulty_settings s JOIN rhythm_difficulty_aggregates a ON a.candidate_stars_x2 IS NOT NULL
        JOIN rhythm_boards b ON b.id=a.board_id WHERE s.id=1 AND s.ratings_public=1 AND b.rules_version=?');
    $query->execute([RH_SCORE_RULES_VERSION]);
    $rows=$query->fetchAll();
    if(!$rows)return ['ratings'=>[]];
    $catalog=rh_catalog();
    $available=ru_enabled($catalog)?array_fill_keys(ru_availability($db,$config,$catalog)['songIds'],true):null;
    $settings=rd_config($config);
    $ratings=[];
    foreach($rows as $row) {
        $song=$catalog['songs'][$row['song_id']] ?? [];
        $bundled=$song['charts'][$row['difficulty']] ?? null;
        $stars=rd_stars($row);
        if($stars===null || !rd_has_sample($row,$settings) || $row['source_hash']===null
            || ($available!==null && !isset($available[$row['song_id']]))
            || isset($song['publicDifficulties']) && !in_array($row['difficulty'],$song['publicDifficulties'],true)
            || !is_string($bundled) || !hash_equals($row['source_hash'],hash('sha256',$bundled)))continue;
        $ratings[]=['songId'=>$row['song_id'],'difficulty'=>$row['difficulty'],'chartHash'=>$row['chart_hash'],'starsX2'=>$stars];
    }
    return ['ratings'=>$ratings];
}

function rd_admin(PDO $db,array $config,array $catalog,array $data): array {
    $settings=rd_config($config);
    $song=$data['songId'] ?? null;
    $difficulty=$data['difficulty'] ?? null;
    if(!is_string($song) || !isset($catalog['songs'][$song]) || !in_array($difficulty,['easy','normal','hard'],true)){
        rh_error(400,'invalid_board','曲・難易度を確認してください。');
    }
    $query=$db->prepare('SELECT b.chart_hash,b.rules_version,a.* FROM rhythm_difficulty_aggregates a
        JOIN rhythm_boards b ON b.id=a.board_id WHERE b.song_id=? AND b.difficulty=?
        ORDER BY b.rules_version DESC,a.window_end DESC,a.play_count DESC,b.chart_hash');
    $query->execute([$song,$difficulty]);
    $bundled=$catalog['songs'][$song]['charts'][$difficulty] ?? null;
    $source=is_string($bundled)?hash('sha256',$bundled):null;
    $rows=[];
    foreach($query as $row){
        $current=(int)$row['rules_version']===RH_SCORE_RULES_VERSION && $source!==null && $row['source_hash']===$source;
        $sampleReady=rd_has_sample($row,$settings);
        $stars=rd_stars($row);
        $rows[]=[
            'chartHash'=>$row['chart_hash'],'rulesVersion'=>(int)$row['rules_version'],'currentSource'=>$current,
            'playCount'=>(int)$row['play_count'],'anonymousCount'=>(int)$row['anonymous_count'],
            'unidentifiedCount'=>(int)$row['unidentified_count'],'crossSongCount'=>(int)$row['cross_song_count'],
            'distribution'=>json_decode($row['distribution'],true,16,JSON_THROW_ON_ERROR),
            'medianBaseScore'=>(float)$row['median_base_score'],'reached90'=>(int)$row['reached_90'],'reached95'=>(int)$row['reached_95'],
            'windowStart'=>(int)$row['window_start'],'windowEnd'=>(int)$row['window_end'],'updatedAt'=>(int)$row['updated_at'],
            'aggregationVersion'=>(int)$row['aggregation_version'],'ratingMethodVersion'=>$row['rating_method_version']===null?null:(int)$row['rating_method_version'],
            'candidateStarsX2'=>$stars,'sampleReady'=>$sampleReady,'publishable'=>$current && $sampleReady && $stars!==null,
        ];
    }
    return ['ratingsPublic'=>rd_is_public($db),'settings'=>$settings,'boards'=>$rows];
}

function rd_set_publication(PDO $db,array $data): array {
    $enabled=$data['enabled'] ?? null;
    if(!is_bool($enabled))rh_error(400,'invalid_publication','公開設定を確認してください。');
    $query=$db->prepare('UPDATE rhythm_difficulty_settings SET ratings_public=?,updated_at=? WHERE id=1');
    $query->execute([(int)$enabled,time()]);
    return ['ratingsPublic'=>rd_is_public($db)];
}
