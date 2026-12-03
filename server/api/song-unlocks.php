<?php
declare(strict_types=1);
require __DIR__.'/song-unlocks-core.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

if(($_SERVER['REQUEST_METHOD'] ?? '')!=='GET'){
    http_response_code(405);
    echo '{"ok":false}';
    exit;
}
try{
    $config=rh_config();
    $catalog=rh_catalog();
    if(!ru_enabled($catalog)){
        echo '{"ok":true,"enabled":false}';
        exit;
    }
    if(!$config)throw new RuntimeException('Song unlocks are unconfigured');
    echo json_encode(['ok'=>true,'enabled'=>true]+ru_availability(rh_db($config),$config,$catalog),JSON_THROW_ON_ERROR);
}catch(Throwable $error){
    error_log('Rhythm song unlocks are unavailable: '.$error->getMessage());
    http_response_code(503);
    echo '{"ok":false}';
}
