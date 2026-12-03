<?php
declare(strict_types=1);
require __DIR__.'/difficulty-core.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

if(($_SERVER['REQUEST_METHOD'] ?? '')!=='GET'){
    http_response_code(405);
    echo '{"ok":false}';
    exit;
}
try {
    $config=rh_config();
    $result=$config?rd_public(rh_db($config),$config):['ratings'=>[]];
    echo json_encode(['ok'=>true]+$result,JSON_THROW_ON_ERROR);
}catch(PDOException $error){
    // A deployment without the additive migration has no visible ratings.
    if($error->getCode()==='42S02')echo '{"ok":true,"ratings":[]}';
    else {
        error_log('Rhythm difficulty database is unavailable');
        http_response_code(503);
        echo '{"ok":false}';
    }
}catch(Throwable $error){
    error_log('Rhythm difficulty is unavailable');
    http_response_code(503);
    echo '{"ok":false}';
}
