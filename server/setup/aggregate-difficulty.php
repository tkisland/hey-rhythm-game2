<?php
declare(strict_types=1);

if(PHP_SAPI!=='cli'){
    http_response_code(404);
    exit;
}
if($argc!==2 || !str_starts_with($argv[1],'/')){
    fwrite(STDERR,"Usage: php aggregate-difficulty.php /absolute/path/to/rhythm\n");
    exit(1);
}
require rtrim($argv[1],'/').'/api/difficulty-core.php';

const RD_AGGREGATION_VERSION = 2;
const RD_BASE_SCORE_CUTOFF = 100_000;

/** Identify the source version used by both bundled and timing-adjusted boards. */
function rd_source_hash(array $board,array $catalog): ?string {
    $bundled=$catalog['songs'][$board['song_id']]['charts'][$board['difficulty']] ?? null;
    if(!is_string($bundled) || (int)$board['rules_version']!==RH_SCORE_RULES_VERSION)return null;
    $source=hash('sha256',$bundled);
    if(hash_equals($source,$board['chart_hash']))return $source;
    $played=json_decode($board['chart_json'],true,64,JSON_THROW_ON_ERROR);
    $origin=$played['midiOrigin'] ?? $played['beatOrigin'] ?? $played['startTime'] ?? null;
    if(!is_float($origin) && !is_int($origin))return null;
    $originNs=(int)floor($origin*1000000000+0.5);
    return hash_equals(hash('sha256',$bundled."\nstart-origin-ns:".$originNs),$board['chart_hash'])?$source:null;
}

function rd_refresh(PDO $db,array $catalog,array $config,int $end): int {
    $settings=rd_config($config);
    $start=$end-$settings['windowDays']*86400;
    $delete=$db->prepare('DELETE FROM rhythm_play_statistics WHERE completed_at<? ORDER BY completed_at LIMIT 1000');
    do {
        $delete->execute([$end-$settings['retentionDays']*86400]);
    }while($delete->rowCount()===1000);

    $db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    $db->beginTransaction();
    try{
        $query=$db->prepare('SELECT board_id,COUNT(*) AS plays,COUNT(DISTINCT anonymous_hash) AS identities,
            SUM(anonymous_hash IS NULL) AS unidentified,SUM(base_score>=900000) AS reached_90,SUM(base_score>=950000) AS reached_95
            FROM rhythm_play_statistics WHERE completed_at>=? AND completed_at<? AND base_score>? GROUP BY board_id');
        $query->execute([$start,$end,RD_BASE_SCORE_CUTOFF]);
        $boards=[];
        foreach($query as $row){
            $boards[$row['board_id']]=$row+['distribution'=>array_fill(0,11,0),'seen'=>0,'median_pair'=>0,'cross_song'=>0];
        }

        $query=$db->prepare('SELECT p.board_id,COUNT(DISTINCT p.anonymous_hash) AS cross_song FROM rhythm_play_statistics p
            JOIN rhythm_boards active_board ON active_board.id=p.board_id JOIN (
            SELECT q.anonymous_hash,b.rules_version FROM rhythm_play_statistics q JOIN rhythm_boards b ON b.id=q.board_id
            WHERE q.anonymous_hash IS NOT NULL AND q.completed_at>=? AND q.completed_at<? AND q.base_score>?
            GROUP BY q.anonymous_hash,b.rules_version HAVING COUNT(DISTINCT b.song_id)>=2
        ) common ON common.anonymous_hash=p.anonymous_hash AND common.rules_version=active_board.rules_version
            WHERE p.completed_at>=? AND p.completed_at<? AND p.base_score>? GROUP BY p.board_id');
        $query->execute([$start,$end,RD_BASE_SCORE_CUTOFF,$start,$end,RD_BASE_SCORE_CUTOFF]);
        foreach($query as $row)$boards[$row['board_id']]['cross_song']=(int)$row['cross_song'];

        $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,false);
        try{
            $query=$db->prepare('SELECT board_id,base_score,COUNT(*) AS frequency FROM rhythm_play_statistics
                WHERE completed_at>=? AND completed_at<? AND base_score>? GROUP BY board_id,base_score ORDER BY board_id,base_score');
            $query->execute([$start,$end,RD_BASE_SCORE_CUTOFF]);
            foreach($query as $row){
                $board=&$boards[$row['board_id']];
                $score=(int)$row['base_score'];
                $endPosition=$board['seen']+(int)$row['frequency'];
                $board['distribution'][intdiv($score,100000)]+=(int)$row['frequency'];
                foreach([intdiv((int)$board['plays']+1,2),intdiv((int)$board['plays']+2,2)] as $position){
                    if($board['seen']<$position && $position<=$endPosition)$board['median_pair']+=$score;
                }
                $board['seen']=$endPosition;
                unset($board);
            }
        }finally{
            $query->closeCursor();
            $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY,true);
        }

        // The snapshot and the absence of a candidate are committed together.
        $db->exec('DELETE FROM rhythm_difficulty_aggregates');
        $lookup=$db->prepare('SELECT song_id,difficulty,rules_version,chart_json,chart_hash FROM rhythm_boards WHERE id=?');
        $insert=$db->prepare('INSERT INTO rhythm_difficulty_aggregates
            (board_id,source_hash,play_count,anonymous_count,unidentified_count,cross_song_count,distribution,
             median_base_score,reached_90,reached_95,window_start,window_end,updated_at,aggregation_version,rating_method_version,candidate_stars_x2)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL)');
        foreach($boards as $id=>$board){
            $lookup->execute([$id]);
            $source=rd_source_hash($lookup->fetch(),$catalog);
            $insert->execute([$id,$source,$board['plays'],$board['identities'],$board['unidentified'],$board['cross_song'],
                json_encode($board['distribution'],JSON_THROW_ON_ERROR),$board['median_pair']/2,$board['reached_90'],$board['reached_95'],
                $start,$end,$end,RD_AGGREGATION_VERSION]);
        }
        $db->commit();
        return count($boards);
    }catch(Throwable $error){
        if($db->inTransaction())$db->rollBack();
        throw $error;
    }
}

try{
    $config=rh_config();
    if(!$config)throw new RuntimeException('Private configuration is missing');
    $db=rh_db($config);
    $lock='rhythm-difficulty-'.substr(hash('sha256',$config['db_name']),0,32);
    $query=$db->prepare('SELECT GET_LOCK(?,0)');
    $query->execute([$lock]);
    if((int)$query->fetchColumn()!==1){
        fwrite(STDERR,"Difficulty aggregation is already running.\n");
        exit(0);
    }
    $count=rd_refresh($db,rh_catalog(),$config,time());
    printf("[%s] Refreshed %d difficulty boards.\n",gmdate(DATE_ATOM),$count);
    // The connection releases the advisory lock when this process exits.
}catch(Throwable $error){
    fwrite(STDERR,'Difficulty aggregation failed ('.get_class($error).', '.$error->getCode().").\n");
    exit(1);
}
