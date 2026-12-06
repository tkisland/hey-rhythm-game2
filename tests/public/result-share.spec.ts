import {test,expect} from '@playwright/test';
import type {Page} from '@playwright/test';
import {api, installVideoTestClock} from '../browser/mock-video';

test.beforeEach(async({page,context})=>{
  await installVideoTestClock(page, new Date('2026-10-27T00:00:00Z'));
  await page.clock.pauseAt(new Date('2026-10-27T00:00:01Z'));
  await page.route('https://firestore.googleapis.com/**',r=>r.fulfill({status:404,body:'{}'}));
  await page.route('**/api/ranking.php**',route=>{
    const action=new URL(route.request().url()).searchParams.get('action');
    return route.fulfill({json:{ok:true,...(action==='status'?{enabled:true}:action==='start'?{token:'a'.repeat(64)}:action==='share'?{id:'b'.repeat(32)}:{entries:[]})}});
  });
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:''}));
  await page.route('https://www.youtube.com/iframe_api',r=>r.fulfill({body:api}));
  await context.route('https://twitter.com/intent/tweet**',r=>r.fulfill({contentType:'text/html',body:'<h1>投稿内容を確認</h1>'}));
  await page.addInitScript(()=>localStorage.setItem('hey-rhythm-settings-v1',JSON.stringify({sound:false})));
  await page.goto('/game.html');
  await expect.poll(()=>page.evaluate(()=>Boolean((window as any).testVideo))).toBe(true);
  await page.clock.runFor(100);await expect(page.locator('#restart')).toBeEnabled();
});

async function begin(page:Page):Promise<void>{
  const start=page.waitForResponse(r=>r.url().includes('action=start'));
  await page.locator('#play-start').click();await page.clock.runFor(16);
  await (await start).finished();await page.clock.runFor(16);
}
async function replay(page:Page):Promise<void>{
  const start=page.waitForResponse(r=>r.url().includes('action=start'));
  await page.locator('#result-replay').click();await page.clock.runFor(32);
  await (await start).finished();await page.clock.runFor(16);
}
test('sharing is user-activated and opens the finalized public result without changing the game',async({page,context})=>{
  const requests:string[]=[];
  context.on('request',request=>{if(new URL(request.url()).hostname==='twitter.com')requests.push(request.url());});
  const share=page.locator('#result-share');await expect(share).not.toBeVisible();await expect(share).not.toHaveAttribute('href',/.+/);
  await begin(page);await page.clock.runFor(7618);await page.keyboard.press('l');await expect(page.locator('#score')).toHaveText('1,968');
  await page.evaluate(()=>{const video=(window as any).testVideo;video.seekTo(220);video.setState(0);});
  await page.clock.runFor(1400);await expect(share).not.toBeVisible();
  await page.clock.runFor(300);await expect(share).toBeVisible();
  const link=new URL((await share.getAttribute('href'))!);
  expect(link.searchParams.get('text')!.split('\n')[1]).toBe(await page.locator('#result-message').innerText());
  expect(link.searchParams.get('text')).toContain('SUPER MOMMY GIRLS / ふつう\nSCORE：1,968\nMAX COMBO：1');
  expect(link.searchParams.get('text')).not.toContain('シークでスキップ');
  await expect.poll(()=>page.locator('#result-share').getAttribute('href')).toContain('id%3D');
  const verified=new URL(new URL((await share.getAttribute('href'))!).searchParams.get('text')!.split('\n').at(-1)!);
  expect(verified.pathname).toBe('/rhythm/share.php');expect(Object.fromEntries(verified.searchParams)).toEqual({id:'b'.repeat(32)});
  const finalLink=new URL((await share.getAttribute('href'))!);
  expect(requests).toEqual([]);
  expect((await share.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const popupPromise=page.waitForEvent('popup');await share.click();const popup=await popupPromise;
  await popup.waitForLoadState();expect(popup.url()).toBe(finalLink.href);expect(await popup.evaluate(()=>window.opener)).toBeNull();
  expect(requests).toHaveLength(1);await expect(page.locator('#result-score')).toHaveText('1,968');await expect(page.locator('#result')).toBeVisible();
  await popup.close();await page.locator('#result-close').click();
  await page.locator('#show-result').click();
  await expect(share).toHaveAttribute('href',finalLink.href);
  await replay(page);
  await expect(share).not.toBeVisible();await expect(share).not.toHaveAttribute('href',/.+/);
  await page.evaluate(()=>{const video=(window as any).testVideo;video.seekTo(220);video.setState(0);});
  await page.clock.runFor(1700);await expect(share).toBeVisible();
  expect(new URL((await share.getAttribute('href'))!).searchParams.get('text')).toContain('SCORE：0\nMAX COMBO：0');
});

test('Biscuit Case shares its own title and play link and distinguishes skipped notes',async({page})=>{
  await page.goto('/game.html?song=biscuit-case&sync=1');
  await expect.poll(()=>page.evaluate(()=>Boolean((window as any).testVideo))).toBe(true);
  await page.clock.runFor(100);await expect(page.locator('#restart')).toBeEnabled();
  await page.evaluate(()=>{const video=(window as any).testVideo;video.seekTo(1);video.playVideo();});
  await page.clock.runFor(32);
  await page.evaluate(()=>(window as any).testVideo.seekTo(200));await page.clock.runFor(32);
  await page.evaluate(()=>(window as any).testVideo.setState(0));await page.clock.runFor(1700);
  const link=new URL((await page.locator('#result-share').getAttribute('href'))!);
  expect(link.searchParams.get('text')).toContain('ビスケットケース / ふつう');
  expect(link.searchParams.get('text')).toContain('シークでスキップ：');
  const fallback=new URL(link.searchParams.get('text')!.split('\n').at(-1)!);
  expect(fallback.pathname).toBe('/rhythm/game.html');expect(fallback.searchParams.get('song')).toBe('biscuit-case');
  expect(fallback.searchParams.has('score')).toBe(false);
  expect(link.searchParams.get('text')!.split('\n').at(-1)).not.toContain('sync=');
});

test('late buffering preserves a combo and eligibility for a result image',async({page})=>{
  await begin(page);
  await page.clock.runFor(7618);await page.keyboard.press('l');
  await expect(page.locator('#combo')).toHaveText('1');
  await page.clock.runFor(250);
  await page.evaluate(()=>{
    const video=(window as any).testVideo;
    video.time=video.getCurrentTime();video.liveClock=false;
  });
  await page.clock.runFor(490);
  await expect(page.locator('#combo')).toHaveText('1');
  await page.evaluate(()=>{
    const video=(window as any).testVideo;
    video.time+=.02;video.setState(3);
  });
  await page.clock.runFor(20);
  await expect(page.locator('#game-notice')).not.toContainText('シーク');
  const untilSecondNote=await page.evaluate(()=>{
    const video=(window as any).testVideo;
    video.liveClock=true;video.playVideo();
    return Math.round((8.011445-video.getCurrentTime())*1000);
  });
  await page.clock.runFor(untilSecondNote);await page.keyboard.press('k');
  await expect(page.locator('#combo')).toHaveText('2');
  await page.clock.fastForward(220000);await page.clock.runFor(1700);
  await expect(page.locator('#result-combo')).toHaveText('2');
  await expect(page.locator('#ranking-name-open')).toBeVisible();
  await expect(page.locator('#result-share')).toHaveAttribute('href',/id%3D/);
});

test('a failed share can retry without blocking ranking or publishing a numeric result URL',async({page})=>{
  let attempts=0;
  await page.route('**/api/ranking.php?action=share',r=>r.fulfill(++attempts===1?{status:503,json:{ok:false,code:'unavailable',message:'retry'}}:{json:{ok:true,id:'c'.repeat(32)}}));
  await begin(page);await page.clock.fastForward(220000);await page.clock.runFor(1700);
  const share=page.locator('#result-share');await expect(page.locator('#result-share-retry')).toBeVisible();
  expect(new URL(new URL((await share.getAttribute('href'))!).searchParams.get('text')!.split('\n').at(-1)!).pathname).toBe('/rhythm/game.html');
  await page.locator('#result-share-retry').click();await expect.poll(()=>share.getAttribute('href')).toContain('id%3D'+'c'.repeat(32));
  await expect(page.locator('#result-share-status')).toBeHidden();
});

test('an early result retries statistics, sharing and ranking with the original payloads',async({page})=>{
  await page.route('**/api/ranking.php?action=status',route=>route.fulfill({json:{ok:true,enabled:true,statisticsEnabled:true}}));
  const requests=new Map<string,unknown[]>();
  const success={statistics:{collected:true},share:{id:'f'.repeat(32)},submit:{entry:{id:'1',name:'TEST',score:0,maxCombo:0,createdAt:1},rank:1}};
  for(const action of ['statistics','share','submit'] as const){
    const sent:unknown[]=[];requests.set(action,sent);
    await page.route('**/api/ranking.php?action='+action,route=>{
      sent.push(route.request().postDataJSON());
      return route.fulfill(sent.length===1 ? {status:422,json:{ok:false,code:'too_early',retryAfterSeconds:3}} : {json:{ok:true,...success[action]}});
    });
  }
  await begin(page);
  const firstStatistics=page.waitForResponse(r=>r.url().includes('action=statistics') && r.status()===422);
  const firstShare=page.waitForResponse(r=>r.url().includes('action=share') && r.status()===422);
  await page.clock.fastForward(220000);await page.clock.runFor(1700);
  await (await firstStatistics).finished();await (await firstShare).finished();
  await expect(page.locator('#result-statistics-status')).toBeHidden();
  await expect(page.locator('#result-share-retry')).toBeHidden();
  const firstSubmit=page.waitForResponse(r=>r.url().includes('action=submit') && r.status()===422);
  await page.locator('#ranking-name-open').click();await page.keyboard.type('TEST');await page.locator('#ranking-submit').click();
  await (await firstSubmit).finished();
  await expect(page.locator('#ranking-panel-status')).toHaveText('登録しています…');
  for(const sent of requests.values())expect(sent).toHaveLength(1);
  await page.clock.runFor(3200);
  await expect(page.locator('#ranking-status')).toContainText('TEST で登録しました！');
  await expect(page.locator('#result-share')).toHaveAttribute('href',/id%3D/);
  await expect.poll(()=>requests.get('statistics')?.length).toBe(2);
  for(const sent of requests.values()){
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
  }
});

test('a delayed share response cannot replace the next play result',async({page})=>{
  let release!:()=>void,seen!:()=>void,first=true;
  const wait=new Promise<void>(resolve=>{release=resolve;}),requested=new Promise<void>(resolve=>{seen=resolve;});
  await page.route('**/api/ranking.php?action=share',async route=>{
    if(first){first=false;seen();await wait;await route.fulfill({json:{ok:true,id:'d'.repeat(32)}});}
    else await route.fulfill({json:{ok:true,id:'e'.repeat(32)}});
  });
  await begin(page);await page.clock.fastForward(220000);await page.clock.runFor(1700);await requested;
  await replay(page);
  const oldResponse=page.waitForResponse(r=>r.url().includes('action=share'));release();await oldResponse;
  await page.clock.runFor(32);await expect(page.locator('#result-share')).not.toHaveAttribute('href',/.+/);
  await page.clock.fastForward(220000);await page.clock.runFor(1700);
  await expect.poll(()=>page.locator('#result-share').getAttribute('href')).toContain('id%3D'+'e'.repeat(32));
});

test('replay keeps a completed statistics retry and cancels the old image retry',async({page})=>{
  await page.route('**/api/ranking.php?action=status',route=>route.fulfill({json:{ok:true,enabled:true,statisticsEnabled:true}}));
  let starts=0,shareAttempts=0;
  const statisticsTokens:string[]=[];
  const early={status:422,json:{ok:false,code:'too_early',retryAfterSeconds:3}};
  await page.route('**/api/ranking.php?action=start',route=>route.fulfill({json:{ok:true,token:String(++starts).repeat(64)}}));
  await page.route('**/api/ranking.php?action=share',route=>{shareAttempts++;return route.fulfill(early);});
  await page.route('**/api/ranking.php?action=statistics',route=>{
    statisticsTokens.push(route.request().postDataJSON().token);
    return route.fulfill(statisticsTokens.length===1 ? early : {json:{ok:true,collected:true}});
  });
  await begin(page);
  const firstShare=page.waitForResponse(response=>response.url().includes('action=share'));
  const firstStatistics=page.waitForResponse(response=>response.url().includes('action=statistics'));
  await page.clock.fastForward(220000);await page.clock.runFor(1700);
  await (await firstShare).finished();await (await firstStatistics).finished();
  await replay(page);await page.clock.runFor(3200);
  await expect.poll(()=>statisticsTokens.length).toBe(2);
  expect(statisticsTokens).toEqual(['1'.repeat(64),'1'.repeat(64)]);
  expect(shareAttempts).toBe(1);
  await expect(page.locator('#result-share')).not.toHaveAttribute('href',/.+/);
});

test('collects a zero-score finish without registration and tolerates unavailable storage and an API error',async({page})=>{
  await page.route('**/api/ranking.php?action=status',route=>route.fulfill({json:{ok:true,enabled:true,statisticsEnabled:true}}));
  const plays:{token:string;anonymousId:string|null;score:number}[]=[];
  await page.route('**/api/ranking.php?action=start',route=>route.fulfill({json:{ok:true,token:(plays.length+1).toString().repeat(64)}}));
  await page.route('**/api/ranking.php?action=statistics',route=>{
    plays.push(route.request().postDataJSON());
    return route.fulfill({status:503,json:{ok:false,code:'unavailable'}});
  });
  let registered=false;
  await page.route('**/api/ranking.php?action=submit',route=>{
    registered=true;
    return route.fulfill({json:{ok:true,entry:{id:'1',name:'TEST',score:0,maxCombo:0,createdAt:1},rank:1}});
  });
  await begin(page);
  await page.clock.fastForward(220000);
  await page.clock.runFor(1700);
  await expect.poll(()=>plays.length).toBe(1);
  expect(plays[0].score).toBe(0);
  expect(plays[0].anonymousId).toMatch(/^[a-f0-9]{32}$/);
  expect(registered).toBe(false);
  await expect(page.locator('#ranking-name-open')).toBeVisible();
  await expect(page.locator('#result-share')).toHaveAttribute('href',/id%3D/);
  await expect(page.locator('#result-statistics-status')).toContainText('プレイ回数の記録を確認できませんでした');

  await replay(page);
  await page.clock.fastForward(220000);
  await page.clock.runFor(1700);
  await expect.poll(()=>plays.length).toBe(2);
  expect(plays[1].anonymousId).toBe(plays[0].anonymousId);
  expect(plays[1].token).not.toBe(plays[0].token);

  await page.evaluate(()=>{
    const get=Storage.prototype.getItem;
    Storage.prototype.getItem=function(key){
      if(key==='hey-rhythm-anonymous-play-v1')throw new DOMException('Blocked','SecurityError');
      return get.call(this,key);
    };
  });
  await replay(page);
  await page.clock.fastForward(220000);
  await page.clock.runFor(1700);
  await expect.poll(()=>plays.length).toBe(3);
  expect(plays[2].anonymousId).toBeNull();
  await expect(page.locator('#result-share')).toHaveAttribute('href',/id%3D/);
  await page.locator('#ranking-name-open').click();
  await page.keyboard.type('test');
  await page.locator('#ranking-submit').click();
  await expect(page.locator('#ranking-status')).toContainText('TEST で登録しました！');
});

test('does not send statistics for a prematurely ended, seeked or speed-modified play',async({page})=>{
  await page.route('**/api/ranking.php?action=status',route=>route.fulfill({json:{ok:true,enabled:true,statisticsEnabled:true}}));
  let plays=0;
  await page.route('**/api/ranking.php?action=statistics',route=>{
    plays++;
    return route.fulfill({json:{ok:true,collected:true}});
  });
  await begin(page);
  await page.clock.runFor(8000);
  await page.evaluate(()=>(window as any).testVideo.setState(0));
  await page.clock.runFor(1700);
  await expect(page.locator('#result')).toBeVisible();
  // This fallback still produces a shareable result, with collection suppressed.
  await expect(page.locator('#result-share')).toHaveAttribute('href',/id%3D/);
  expect(plays).toBe(0);

  await replay(page);
  await page.clock.runFor(8000);
  await page.evaluate(()=>(window as any).testVideo.seekTo(100));
  await page.clock.runFor(100);
  await page.clock.fastForward(150000);
  await page.clock.runFor(1700);
  await expect(page.locator('#ranking-status')).toContainText('シーク');
  expect(plays).toBe(0);

  await replay(page);
  await page.evaluate(()=>(window as any).testVideo.setPlaybackRate(.75));
  await page.clock.runFor(100);
  await page.evaluate(()=>(window as any).testVideo.setPlaybackRate(1));
  await page.clock.fastForward(220000);
  await page.clock.runFor(1700);
  await expect(page.locator('#ranking-status')).toContainText('再生速度');
  expect(plays).toBe(0);
});
