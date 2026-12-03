<?php
declare(strict_types=1);
require_once __DIR__.'/core.php';

const RU_MIN_COMPLETION_SCORE = 500_000;

function ru_enabled(array $catalog): bool {
    return ($catalog['songUnlocks'] ?? false)===true;
}

function ru_timestamp(mixed $value): int {
    $date=is_string($value)?DateTimeImmutable::createFromFormat(DateTimeInterface::ATOM,$value):false;
    if(!$date || $date->format(DateTimeInterface::ATOM)!==$value || $date->getTimestamp()<=0){
        throw new RuntimeException('Invalid song unlock date');
    }
    return $date->getTimestamp();
}

function ru_schedule(array $config,array $catalog): array {
    $campaign=$config['song_unlocks'] ?? null;
    $schedule=$campaign['schedule'] ?? null;
    if(!is_array($schedule) || !$schedule){
        throw new RuntimeException('Song unlocks require a schedule');
    }
    $startsAt=ru_timestamp($campaign['starts_at'] ?? null);
    $songs=array_keys(array_filter($catalog['songs'],static fn($song)=>!empty($song['charts'])));
    $rules=[];
    foreach($schedule as $song=>$rule){
        if(!in_array($song,$songs,true) || !is_array($rule))throw new RuntimeException('Invalid song unlock rule');
        $plays=$rule['plays'] ?? null;
        $date=isset($rule['date'])?ru_timestamp($rule['date']):null;
        if(($plays===null && $date===null) || ($plays!==null && (!is_int($plays) || $plays<1 || $plays>1000000000))
            || ($date!==null && $date<$startsAt)){
            throw new RuntimeException('Invalid song unlock condition');
        }
        $rules[$song]=['plays'=>$plays,'date'=>$date];
    }
    if(!array_diff($songs,array_keys($rules)))throw new RuntimeException('An initial public song is required');
    return [$startsAt,$songs,$rules];
}

// Caller holds a transaction. All new completions and unlocks share the counter row lock.
function ru_update(PDO $db,array $config,array $catalog,?array $completion=null): array {
    [$startsAt,$songs,$rules]=ru_schedule($config,$catalog);
    $query=$db->prepare('INSERT INTO rhythm_song_unlock_progress (id,starts_at) VALUES (1,?) ON DUPLICATE KEY UPDATE id=id');
    $query->execute([$startsAt]);
    $progress=$db->query('SELECT starts_at,play_count FROM rhythm_song_unlock_progress WHERE id=1 FOR UPDATE')->fetch();
    if((int)$progress['starts_at']!==$startsAt)throw new RuntimeException('Song unlock start date already recorded');
    $now=time();
    $total=(int)$progress['play_count'];
    $released=$db->query('SELECT song_id,unlocked_at FROM rhythm_song_unlocks FOR UPDATE')->fetchAll(PDO::FETCH_KEY_PAIR);
    if($completion!==null && (int)$completion['issued_at'] >= $startsAt){
        $song=$completion['song_id'];
        $rule=$rules[$song] ?? null;
        if($rule!==null && !isset($released[$song]) && ($rule['date']===null || $rule['date']>$now)){
            rh_error(409,'song_locked','この曲はまだ解禁されていません。');
        }
        if($completion['score']>=RU_MIN_COMPLETION_SCORE){
            $db->exec('UPDATE rhythm_song_unlock_progress SET play_count=play_count+1 WHERE id=1');
            $total++;
        }
    }

    $pendingPlays=null;$pendingDate=null;$available=[];$daily=[];$recent=[];
    $today=(new DateTimeImmutable('@'.$now))->setTimezone(new DateTimeZone('Asia/Tokyo'))->setTime(0,0)->getTimestamp();
    $insert=$db->prepare('INSERT INTO rhythm_song_unlocks (song_id,unlocked_at) VALUES (?,?)');
    foreach($songs as $song){
        $rule=$rules[$song] ?? null;
        if(isset($released[$song])){
            $at=(int)$released[$song];
        }elseif($rule===null){
            $at=0;
            $insert->execute([$song,$at]);
        }else{
            $plays=$rule['plays'];$date=$rule['date'];
            $at=$date!==null && $date<=$now ? $date : ($plays!==null && $total>=$plays ? $now : null);
            if($at===null){
                if($plays!==null)$pendingPlays=min($pendingPlays ?? $plays-$total,$plays-$total);
                if($date!==null)$pendingDate=min($pendingDate ?? $date,$date);
                continue;
            }
            $insert->execute([$song,$at]);
        }
        $available[]=$song;
        if($at<$today)$daily[]=$song;
        if($at>0 && $at<=$now && $now-$at<7*86400)$recent[]=$song;
    }
    return ['songIds'=>$available,'dailySongIds'=>$daily,'newSongIds'=>$recent,'playCount'=>$total,'remainingPlays'=>$pendingPlays,'nextReleaseAt'=>$pendingDate];
}

function ru_availability(PDO $db,array $config,array $catalog): array {
    $db->beginTransaction();
    try{
        $state=ru_update($db,$config,$catalog);
        $db->commit();
        return $state;
    }catch(Throwable $error){
        if($db->inTransaction())$db->rollBack();
        throw $error;
    }
}

function ru_require_song(PDO $db,array $config,array $catalog,string $song): void {
    if(ru_enabled($catalog) && !in_array($song,ru_availability($db,$config,$catalog)['songIds'],true)){
        rh_error(409,'song_locked','この曲はまだ解禁されていません。');
    }
}
