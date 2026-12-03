import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const date=seconds=>new Date(seconds*1000).toISOString().slice(0,19)+'+00:00';

export async function testSongUnlocks({api,docker,sql,start,perfect,board,php,catalog,putCatalog}){
  const migration=readFileSync('server/setup/005-song-unlocks.sql','utf8');
  const endpoint='http://127.0.0.1:4194/rhythm/api/song-unlocks.php';
  const status=async(expected=200)=>{
    const response=await fetch(endpoint);
    assert.equal(response.status,expected);
    assert.equal(response.headers.get('cache-control'),'no-store');
    return response.json();
  };
  const thresholdSong='unlock-by-count', dateSong='unlock-by-date', bothSong='unlock-by-next-date';
  const locked={...board,songId:thresholdSong};
  const fixture=catalog.songs[board.songId];
  const now=Math.floor(Date.now()/1000), startsAt=date(now-120);
  const saveConfig=schedule=>{
    const encoded=Buffer.from(JSON.stringify({starts_at:startsAt,schedule})).toString('base64');
    docker(['exec',php,'php','-r',`$p='/private/config.php';$c=require $p;$c['statistics_enabled']=true;
      $c['song_unlocks']=json_decode(base64_decode('${encoded}'),true);
      if(!file_put_contents($p.'.next','<?php return '.var_export($c,true).';') || !rename($p.'.next',$p))exit(1);`]);
  };
  const schedule={
    [thresholdSong]:{plays:2},
    [dateSong]:{plays:999,date:date(now-10)},
    [bothSong]:{date:date(now+86400)},
  };
  const originalFlag=catalog.songUnlocks;
  docker(['exec',php,'php','-r',"if(!copy('/private/config.php','/private/config.unlock-backup'))exit(1);"]);
  try{
    assert.deepEqual(await status(),{ok:true,enabled:false});
    const early=await start(board);
    sql(`UPDATE rhythm_sessions SET issued_at=UNIX_TIMESTAMP()-180 WHERE token_hash='${hash(early)}';`);
    for(const id of Object.keys(schedule))catalog.songs[id]=fixture;
    catalog.songUnlocks=true;
    putCatalog();
    await status(503);
    sql(migration);
    saveConfig(schedule);

    let state=await status();
    assert.equal(state.playCount,0,'existing difficulty records are not counted');
    assert.equal(state.remainingPlays,2);
    assert.equal(state.nextReleaseAt,now+86400);
    assert.ok(state.songIds.includes(board.songId));
    assert.ok(state.songIds.includes(dateSong),'a release date can beat the play count');
    assert.ok(!state.songIds.includes(thresholdSong));
    assert.deepEqual(state.newSongIds,[dateSong],'only the recently unlocked song is new');
    assert.equal((await api('start',locked,409)).code,'song_locked');
    assert.equal((await api('leaderboard',locked,409)).code,'song_locked');
    await api('statistics',{token:early,...perfect});
    assert.equal((await status()).playCount,0,'a play started before launch does not count');

    const first=await start(board);
    await Promise.all([api('statistics',{token:first,...perfect}),api('statistics',{token:first,...perfect})]);
    await api('submit',{token:first,name:'COUNT',...perfect});
    state=await status();
    assert.equal(state.playCount,1);
    assert.equal(state.remainingPlays,1);
    assert.ok(!state.songIds.includes(thresholdSong));

    const second=await start(board);
    await api('statistics',{token:second,...perfect});
    state=await status();
    assert.equal(state.playCount,2);
    assert.equal(state.remainingPlays,null);
    assert.ok(state.songIds.includes(thresholdSong));
    assert.ok(state.newSongIds.includes(thresholdSong),'a play-count unlock is new too');
    assert.ok((await api('start',locked)).token);
    assert.ok(Array.isArray((await api('leaderboard',locked)).entries));

    sql(`UPDATE rhythm_song_unlocks SET unlocked_at=UNIX_TIMESTAMP()-7*86400 WHERE song_id='${thresholdSong}';`);
    state=await status();
    assert.ok(state.songIds.includes(thresholdSong),'expiry keeps the song available');
    assert.ok(!state.newSongIds.includes(thresholdSong),'the NEW period ends after seven days');

    // Cleanup of difficulty observations and a subsequent schedule edit preserve progress.
    sql(`DELETE FROM rhythm_play_statistics WHERE token_hash='${hash(first)}';`);
    sql(migration);
    saveConfig({...schedule,[thresholdSong]:{plays:500},[bothSong]:{date:date(now-5)}});
    state=await status();
    assert.equal(state.playCount,2);
    assert.equal(state.nextReleaseAt,null);
    assert.ok(state.songIds.includes(thresholdSong));
    assert.ok(state.songIds.includes(bothSong));
    assert.equal(state.remainingPlays,null);
    console.log('Song unlocks: launch date, shared thresholds, calendar releases, deduplication, direct API denial and permanent releases passed.');
  }finally{
    docker(['exec',php,'php','-r',"if(!rename('/private/config.unlock-backup','/private/config.php'))exit(1);"]);
    catalog.songUnlocks=originalFlag;
    for(const id of Object.keys(schedule))delete catalog.songs[id];
    putCatalog();
    sql('TRUNCATE TABLE rhythm_rate_limits;');
  }
}
