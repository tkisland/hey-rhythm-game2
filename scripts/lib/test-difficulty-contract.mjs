import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const site='http://127.0.0.1:4194';
const root=`${site}/rhythm/`;

export async function testDifficulty({api,docker,sql,start,perfect,miss,board,php,catalog,putCatalog,auth}){
  const ratings=async()=>{
    const response=await fetch(root+'api/difficulty.php');
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    return response.json();
  };
  const mod=async(data,token=auth.admin,expected=200)=>{
    const response=await fetch(root+'api/moderation.php',{method:'POST',headers:{'content-type':'application/json',origin:site},
      body:JSON.stringify({...data,idToken:token})});
    const body=await response.json();
    assert.equal(response.status,expected,JSON.stringify(body));
    return body;
  };
  const fixture=catalog.songs[board.songId].charts[board.difficulty];
  const secondBoard={...board,songId:'difficulty-test-second'};
  const boardId=hash(`${board.songId}|${board.difficulty}|${board.chartHash}|rules${board.rulesVersion}`);
  const secondId=hash(`${secondBoard.songId}|${secondBoard.difficulty}|${board.chartHash}|rules${board.rulesVersion}`);
  const initialFirebase=catalog.firebase;
  catalog.firebase={projectId:'admin-test',apiKey:'fixture-key'};
  catalog.songs[secondBoard.songId]={title:'Statistics second song',videoId:'abcdefghijk',publicDifficulties:[board.difficulty],charts:{[board.difficulty]:fixture}};
  putCatalog();
  docker(['cp','server/setup/aggregate-difficulty.php',`${php}:/private/aggregate-difficulty.php`]);
  const aggregate=()=>docker(['exec',php,'php','/private/aggregate-difficulty.php','/app/rhythm']);
  async function config(enabled){
    docker(['exec',php,'php','-r',`$file='/private/config.php'; $c=require $file; $c['statistics_enabled']=${enabled};
      if(!file_put_contents($file.'.next','<?php return '.var_export($c,true).';') || !rename($file.'.next',$file))exit(1);`]);
    for(let attempt=0;attempt<20;attempt++){
      if((await api('status')).statisticsEnabled===enabled)return;
      await new Promise(resolve=>setTimeout(resolve,200));
    }
    assert.fail('The HTTP server did not observe the updated statistics setting');
  }
  const absent={ok:true,ratings:[]};
  const dashboard={action:'difficulty',songId:board.songId,difficulty:board.difficulty};
  const stats=async()=>mod(dashboard);
  const publication=enabled=>({action:'difficulty-publication',enabled});
  const anonymousId='12'.repeat(16);
  const zero={score:0,maxCombo:0,results:perfect.results.map(({id})=>({id,judgement:'MISS'}))};
  try {
    assert.deepEqual(await ratings(),absent);
    assert.equal((await stats()).ratingsPublic,false);
    assert.equal((await stats()).settings.collectionEnabled,false);
    await mod(dashboard,null,401);
    await mod(dashboard,auth.viewer,403);
    await mod(publication(true),auth.viewer,403);
    await mod(publication('true'),auth.admin,400);
    const inactiveToken=await start(board);
    assert.equal((await api('statistics',{token:inactiveToken,anonymousId,...perfect})).collected,false);
    assert.equal(Number(sql('SELECT COUNT(*) FROM rhythm_play_statistics;').split('\n')[1]),0);
    await config(true);
    assert.equal((await stats()).settings.collectionEnabled,true);
    const token=(await api('start',board)).token;
    const tooEarly=await api('statistics',{token,anonymousId,...perfect},422);
    assert.equal(tooEarly.code,'too_early');assert.ok(tooEarly.retryAfterSeconds>0);
    assert.equal(Number(sql('SELECT COUNT(*) FROM rhythm_play_statistics;').split('\n')[1]),0);
    sql(`UPDATE rhythm_sessions SET issued_at=UNIX_TIMESTAMP()-300 WHERE token_hash='${hash(token)}';`);
    await api('statistics',{token,anonymousId,...perfect},403,'https://preview.example');
    await api('statistics',{token,anonymousId:'not an id',...perfect},422);
    await api('statistics',{token,anonymousId,...perfect,score:999999},422);
    await api('statistics',{token,anonymousId,...perfect,results:perfect.results.slice(1)},422);
    const normal={token,anonymousId,...perfect};
    await Promise.all([api('statistics',normal),api('statistics',normal)]);
    await api('statistics',{...normal,...miss},409);
    await api('submit',{token,name:'STAT',...miss},409);
    await api('share',{token,...miss},409);
    await api('submit',{token,name:'STAT',...perfect});
    await api('share',{token,...perfect});
    await api('statistics',{...normal,anonymousId:'34'.repeat(16),results:[...perfect.results].reverse()});

    const ranked=await start(board);
    await api('submit',{token:ranked,name:'RANK',...perfect});
    await api('statistics',{token:ranked,anonymousId,...miss},409);
    const shared=await start(board);
    await api('share',{token:shared,...perfect});
    await api('statistics',{token:shared,anonymousId,...miss},409);
    await api('statistics',{token:await start(board),anonymousId,...zero});
    await api('statistics',{token:await start(board),...perfect});
    await api('statistics',{token:await start(secondBoard),anonymousId,...perfect});

    const rows=sql('SELECT board_id,anonymous_hash,base_score FROM rhythm_play_statistics ORDER BY board_id,base_score;');
    assert.ok(!rows.includes(anonymousId),'raw browser IDs never enter MySQL');
    assert.equal(rows.match(/\bNULL\b/g)?.length,1);
    assert.equal(Number(sql('SELECT COUNT(DISTINCT anonymous_hash) FROM rhythm_play_statistics;').split('\n')[1]),1);
    assert.equal(Number(sql('SELECT COUNT(*) FROM rhythm_play_statistics;').split('\n')[1]),4);
    sql(`DELETE FROM rhythm_sessions WHERE token_hash='${hash(token)}';`);
    assert.equal(Number(sql('SELECT COUNT(*) FROM rhythm_play_statistics;').split('\n')[1]),4);
    // Reach the production sample defaults and exercise the exact score boundary.
    const records=Array.from({length:97},(_,index)=>
      `('${hash('token'+index)}','${boardId}','${hash('identity'+index%29)}','${hash('result'+index)}',1000000,1,0,0,0,UNIX_TIMESTAMP()-10)`);
    const secondOnlyId=hash('second-song-qualified-only');
    records.push(`('${hash('expired')}','${boardId}',NULL,'${hash('expired-result')}',0,0,0,0,1,UNIX_TIMESTAMP()-366*86400)`);
    records.push(`('${hash('below cutoff')}','${boardId}',NULL,'${hash('below cutoff result')}',99999,0,0,0,1,UNIX_TIMESTAMP()-10)`);
    records.push(`('${hash('at cutoff')}','${boardId}','${secondOnlyId}','${hash('at cutoff result')}',100000,1,0,0,0,UNIX_TIMESTAMP()-10)`);
    records.push(`('${hash('above cutoff')}','${boardId}','${hash('identity0')}','${hash('above cutoff result')}',100001,1,0,0,0,UNIX_TIMESTAMP()-10)`);
    records.push(`('${hash('second under cutoff')}','${secondId}','${hash('identity0')}','${hash('second low result')}',100000,1,0,0,0,UNIX_TIMESTAMP()-10)`);
    records.push(`('${hash('second synthetic')}','${secondId}','${secondOnlyId}','${hash('odd median')}',999999,0,0,0,1,UNIX_TIMESTAMP()-10)`);
    sql(`INSERT INTO rhythm_play_statistics VALUES ${records.join(',')}; UPDATE rhythm_play_statistics SET completed_at=completed_at-10;`);
    for(let i=0;i<2;i++)aggregate();
    const [snapshot]=(await stats()).boards;
    assert.equal(snapshot.playCount,100);
    assert.equal(snapshot.anonymousCount,30);
    assert.equal(snapshot.unidentifiedCount,1);
    assert.equal(snapshot.crossSongCount,1);
    assert.equal(snapshot.medianBaseScore,1_000_000);
    assert.equal(snapshot.reached90,99);
    assert.equal(snapshot.reached95,99);
    assert.deepEqual(snapshot.distribution,[0,1,0,0,0,0,0,0,0,0,99]);
    assert.equal(snapshot.aggregationVersion,2);
    assert.equal(snapshot.sampleReady,true);
    assert.equal(snapshot.candidateStarsX2,null);
    assert.equal(snapshot.ratingMethodVersion,null);
    assert.equal(snapshot.publishable,false);
    const [secondSnapshot]=(await mod({...dashboard,songId:secondBoard.songId})).boards;
    assert.equal(secondSnapshot.medianBaseScore,999999.5);
    assert.equal(secondSnapshot.crossSongCount,1);
    assert.equal(Number(sql(`SELECT COUNT(*) FROM rhythm_play_statistics WHERE board_id='${boardId}' AND base_score<=100000;`).split('\n')[1]),3);
    assert.equal(Number(sql(`SELECT COUNT(*) FROM rhythm_play_statistics WHERE token_hash='${hash('expired')}';`).split('\n')[1]),0);
    assert.deepEqual(await ratings(),absent);

    // Seed a candidate only in the isolated DB, because production has no method yet.
    sql('UPDATE rhythm_difficulty_aggregates SET candidate_stars_x2=7,rating_method_version=1;');
    assert.equal((await stats()).boards[0].publishable,true);
    assert.deepEqual(await ratings(),absent,'an eligible candidate stays private by default');
    assert.equal((await mod(publication(true))).ratingsPublic,true);
    assert.deepEqual(await ratings(),{ok:true,ratings:[{songId:board.songId,difficulty:board.difficulty,chartHash:board.chartHash,starsX2:7}]});
    sql(readFileSync('server/setup/004-play-statistics.sql','utf8'));
    assert.equal((await stats()).ratingsPublic,true,'rerunning the additive SQL preserves the switch');
    catalog.songs[board.songId].charts[board.difficulty]=JSON.stringify({...JSON.parse(fixture),title:'Later MIDI'});
    putCatalog();
    assert.deepEqual(await ratings(),absent,'old MIDI ratings cannot carry into a new bundled chart');
    catalog.songs[board.songId].charts[board.difficulty]=fixture;
    putCatalog();
    assert.equal((await mod(publication(false))).ratingsPublic,false);
    assert.deepEqual(await ratings(),absent);
    assert.equal((await api('statistics',{token:await start(board),anonymousId,...perfect})).collected,true);
    assert.equal((await stats()).boards[0].candidateStarsX2,7,'switching off keeps the snapshot');
    assert.equal(Number(sql(`SELECT COUNT(*) FROM rhythm_play_statistics WHERE board_id='${boardId}';`).split('\n')[1]),104);
    sql('RENAME TABLE rhythm_play_statistics TO rhythm_play_statistics_unavailable;');
    try{
      const unaffected=await start(board);
      await api('statistics',{token:unaffected,anonymousId,...perfect},503);
      await api('submit',{token:unaffected,name:'OKAY',...perfect});
      await api('share',{token:unaffected,...perfect});
    }finally{sql('RENAME TABLE rhythm_play_statistics_unavailable TO rhythm_play_statistics;');}
    console.log('Difficulty: verified completion, inclusive score cutoff, raw score retention, HMAC, cross-song counts, idempotence, permissions and publication OFF/ON/OFF passed.');
  }finally{
    await config(false);
    delete catalog.songs[secondBoard.songId];
    catalog.songs[board.songId].charts[board.difficulty]=fixture;
    catalog.firebase=initialFirebase;
    putCatalog();
    sql('TRUNCATE TABLE rhythm_rate_limits;');
  }
}
