<?php
declare(strict_types=1);
require __DIR__.'/song-unlocks-core.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
try {
    $action=$_GET['action'] ?? '';$method=$_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (!in_array($action,['status','start','submit','share','leaderboard','statistics'],true)) rh_error(404,'not_found','ランキングの操作が見つかりません。');
    $post=in_array($action,['start','submit','share','statistics'],true);
    if ($method!==($post ? 'POST' : 'GET')) rh_error(405,'method','この操作方法は利用できません。');
    $config=rh_config();
    if ($action==='status') {
        $enabled=false;
        if ($config) { try { rh_db($config);rh_catalog();$enabled=true; } catch (Throwable $error) { error_log('Rhythm ranking: '.$error->getMessage()); } }
        echo json_encode(['ok'=>true,'enabled'=>$enabled,'statisticsEnabled'=>$enabled && ($config['statistics_enabled'] ?? false)===true]);exit;
    }
    if (!$config) rh_error(503,'not_configured','ランキングは準備中です。');
    if ($post && ($_SERVER['HTTP_ORIGIN'] ?? '')!==($config['allowed_origin'] ?? 'https://hey.jpn.org')) rh_error(403,'origin','このサイトから登録してください。');
    $db=rh_db($config);
    $catalog=rh_catalog();
    if($action==='statistics'){
        require_once __DIR__.'/difficulty-core.php';
        echo json_encode(['ok'=>true]+rd_record($db,$config,rh_input(),$catalog),JSON_THROW_ON_ERROR);
        exit;
    }
    if ($action==='start'){
        $data=rh_input();
        if(ru_enabled($catalog)){
            [,$song]=rh_board_key($data,$catalog);
            ru_require_song($db,$config,$catalog,$song);
        }
        $result=rh_start($db,$config,$catalog,$data);
    }
    elseif ($action==='share') {
        if(!rh_has_shared_results($db))rh_error(503,'share_setup','共有機能を準備中です。');
        $result=rh_share($db,$catalog,rh_input());
        require_once __DIR__.'/../share-common.php';
        $image=rs_cached_image(rs_result(['id'=>$result['id']],$db));fclose($image);
    }
    elseif ($action==='submit') $result=rh_submit($db,rh_input());
    else {
        [$id,$song]=rh_board_key($_GET,$catalog);
        ru_require_song($db,$config,$catalog,$song);
        $query=$db->prepare('SELECT e.id,e.name,e.score,e.max_combo,e.created_at FROM '.rh_public_entries($db).' WHERE '.rh_visible_filter($db).'e.board_id=? ORDER BY e.score DESC,e.max_combo DESC,e.id ASC LIMIT 20');$query->execute([$id]);
        $result=['entries'=>array_map('rh_entry',$query->fetchAll())];
    }
    echo json_encode(['ok'=>true]+$result,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
} catch (RankingError $error) {
    http_response_code($error->httpStatus);
    $body=['ok'=>false,'code'=>$error->errorCode,'message'=>$error->getMessage()];
    if($error->retryAfterSeconds!==null)$body['retryAfterSeconds']=$error->retryAfterSeconds;
    echo json_encode($body,JSON_UNESCAPED_UNICODE);
} catch (Throwable $error) {
    error_log('Rhythm ranking: '.$error->getMessage());http_response_code(503);
    echo json_encode(['ok'=>false,'code'=>'unavailable','message'=>'ランキングに接続できません。少し待ってから再度お試しください。'],JSON_UNESCAPED_UNICODE);
}
