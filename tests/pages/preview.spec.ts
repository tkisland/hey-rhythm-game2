import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {api} from '../browser/mock-video';
import {DEFAULT_SONG, SONGS} from '../../src/songs';
import {parseChart} from '../../src/chart-data';
import {chartOrigin,chartTimingSource,timingNanoseconds} from '../../src/chart-timing';
import {timingData} from '../../src/cloud-timing';
import {loadEnv} from 'vite';
import {parseCloudConfig} from '../../src/cloud-schema';
const configured=Boolean(parseCloudConfig(loadEnv('pages',process.cwd(),'').VITE_FIREBASE_CONFIG));

test.beforeEach(async({page})=>{
  await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+1000));
  await page.route('https://firestore.googleapis.com/**',r=>r.fulfill({status:404,body:'{}'}));
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:''}));
  await page.route('https://www.youtube.com/iframe_api',r=>r.fulfill({body:api}));
  await page.addInitScript(()=>localStorage.setItem('hey-rhythm-settings-v1',JSON.stringify({sound:false})));
});

test('plays every bundled song beneath the Pages path without PHP requests',async({page,request})=>{
  const backend:string[]=[],errors:string[]=[];
  page.on('request',r=>{if(/\.php(?:\?|$)|identitytoolkit\.googleapis|securetoken\.googleapis/.test(r.url()))backend.push(r.url());});
  page.on('pageerror',e=>errors.push(e.message));
  for(const song of SONGS){
    await page.goto('./');await expect(page.locator('#pages-preview-notice')).toContainText('テストプレイ環境');
    await expect(page.locator('.song-card')).toHaveCount(SONGS.length);
    await page.locator(`[data-song="${song.id}"] .song-play`).click();
    await expect(page).toHaveURL(new RegExp(`/hey-rtm-game/game.html\\?song=${song.id}$`));
    await expect.poll(()=>page.evaluate(()=>Boolean((window as any).testVideo))).toBe(true);
    await page.clock.runFor(100);
    await expect(page.locator('#play-start')).toBeEnabled();
    expect(await page.evaluate(()=>(window as any).testVideo.options.videoId)).toBe(song.videoId);
    await page.locator('#play-start').click();await page.clock.runFor(100);
    await expect(page.locator('#player-status')).toContainText('MVと同期してプレイ中');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.lane-button')].every(button=>{const bounds=button.getBoundingClientRect();return bounds.top>=0&&bounds.bottom<=innerHeight;}))).toBe(true);
  }
  await page.goto('./rankings.html');await expect(page.locator('#ranking-page-status')).toContainText('テスト環境ではランキングを利用できません');
  expect(backend).toEqual([]);expect(errors).toEqual([]);
  for(const file of ['api/ranking.php','api/difficulty.php','api/song-unlocks.php','share.php','api/catalog.json','.vite/manifest.json'])expect((await request.get(file)).status()).toBe(404);
  const html=await (await request.get('./')).text();expect(html).toContain('noindex, nofollow');
});

test('publishes the site information and preview notice on Pages',async({page,request})=>{
  await page.goto('./');
  await page.getByRole('link',{name:'このサイトについて'}).click();
  await expect(page).toHaveURL(/\/hey-rtm-game\/about.html$/);
  await expect(page.locator('#pages-preview-notice')).toContainText('テストプレイ環境');
  await expect(page.getByRole('link',{name:'@zdugngn'})).toHaveAttribute('href','https://x.com/zdugngn');
  expect(await (await request.get('about.html')).text()).toContain('noindex, nofollow');
});

test('finishes a normal play with a result and no ranking or sharing controls',async({page})=>{
  const backend:string[]=[];page.on('request',r=>{if(/\.php(?:\?|$)|identitytoolkit\.googleapis|securetoken\.googleapis/.test(r.url()))backend.push(r.url());});
  await page.goto('./game.html?song=playful-romantic');
  await expect.poll(()=>page.evaluate(()=>Boolean((window as any).testVideo))).toBe(true);await page.clock.runFor(100);
  await expect(page.locator('#play-start')).toBeEnabled();
  await page.locator('#play-start').click();await page.clock.runFor(100);
  for(let second=0;second<212;second++)await page.clock.fastForward(1000);
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#result-ranking')).toBeHidden();await expect(page.locator('#result-share')).toBeHidden();
  expect(backend).toEqual([]);
  await page.getByRole('button',{name:'もういちど遊ぶ',exact:true}).click();await page.clock.runFor(100);
  await expect(page.locator('#result')).toBeHidden();
});

test('opens and completes the sample play from the song card',async({page})=>{
  await page.goto('./');
  await page.locator('[data-song="playful-romantic"]').getByRole('link',{name:'お手本プレイ',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>Boolean((window as any).testVideo))).toBe(true);await page.clock.runFor(100);
  await expect(page.locator('#demo-badge')).toBeVisible();await page.locator('#play-start').click();
  for(let second=0;second<212;second++)await page.clock.fastForward(1000);
  await expect(page.locator('#result')).toBeVisible();
  await expect(page.locator('#result-counts div').filter({hasText:'PERFECT'}).locator('strong')).toHaveText('547');
  await expect(page.locator('#result-ranking')).toBeHidden();await expect(page.locator('#result-share')).toBeHidden();
});

test('exposes configured Google login without loading the editor before authorization',async({page})=>{
  const editorRequests:string[]=[];
  page.on('request',r=>{if(r.url().includes('admin-timing-template'))editorRequests.push(r.url());});
  await page.goto('./admin.html');await page.clock.runFor(100);
  await expect(page.locator('#pages-admin-warning')).toContainText('公開した開始位置は本番にも反映');
  await expect(page.locator('a[href="https://hey.jpn.org/rhythm/moderation.html"]')).toHaveText('本番のランキング管理');
  if(configured){
    await expect(page.locator('#google-login')).toBeEnabled();
    await expect(page.locator('#login-status')).toHaveText('Googleでログインしてください。');
  }else{
    await expect(page.locator('#google-login')).toBeDisabled();
    await expect(page.locator('#login-status')).toContainText('準備中');
  }
  await expect(page.locator('#admin-tools')).toBeHidden();await expect(page.locator('#record-toggle')).toHaveCount(0);
  expect(editorRequests).toEqual([]);
});

test('plays the MIDI chart at its published timing and ignores legacy full-chart data on Pages',async({page})=>{
  test.skip(!configured,'No Firebase Web configuration in this build.');
  const chart=parseChart(readFileSync(new URL('../../src/charts/smg005.json',import.meta.url),'utf8'),true,DEFAULT_SONG);
  const source=await chartTimingSource(DEFAULT_SONG.id,chart);
  const timing={...timingData(source,'normal',timingNanoseconds(chartOrigin(chart)+.5)),revision:1};
  const fields=Object.fromEntries(Object.entries(timing).map(([key,value])=>[key,typeof value==='number'?{integerValue:String(value)}:{stringValue:value}]));
  let legacyReads=0;
  await page.route('https://firestore.googleapis.com/**/publishedCharts/super-mommy-girls?*',r=>{legacyReads++;return r.fulfill({json:{fields:{}}});});
  await page.route(`https://firestore.googleapis.com/**/publishedCharts/${source.documentId}?*`,r=>r.fulfill({json:{fields}}));
  await page.goto('./game.html?mode=demo');await expect.poll(()=>page.evaluate(()=>Boolean((window as any).testVideo))).toBe(true);await page.clock.runFor(100);
  await expect(page.locator('#chart-info')).toContainText('508 NOTES');
  await page.locator('#play-start').click();await page.clock.runFor(8000);
  await expect(page.locator('#score')).toHaveText('0');
  await page.clock.runFor(200);await expect(page.locator('#score')).toHaveText('1,968');
  expect(legacyReads).toBe(0);
});
