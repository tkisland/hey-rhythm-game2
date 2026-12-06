import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { api } from '../browser/mock-video';
import { applyChartTiming, chartTimingSource, timingNanoseconds } from '../../src/chart-timing';
import { timingData } from '../../src/cloud-timing';
import { DEFAULT_SONG } from '../../src/songs';
import { parseChart } from '../../src/chart-data';

const base='http://127.0.0.1:8080',documents=`${base}/v1/projects/demo-hey-rtm/databases/(default)/documents`;
const originInput='#alignment-origin';
async function seed(path: string, values: Record<string, string | number | boolean>) {
  const fields=Object.fromEntries(Object.entries(values).map(([key,value])=>[
    key, typeof value==='boolean' ? {booleanValue:value} : typeof value==='number' ? {integerValue:String(value)} : {stringValue:value},
  ]));
  const response=await fetch(`${documents}/${path}`,{method:'PATCH',headers:{'content-type':'application/json',authorization:'Bearer owner'},body:JSON.stringify({fields})});
  expect(response.ok).toBe(true);
}
const role = (uid: string, enabled=true) => seed('admins/'+encodeURIComponent(uid),{enabled});
async function signIn(page:Page, grant=true) {
  const email=`admin-${crypto.randomUUID()}@example.test`;
  const uid=await page.evaluate(async email => (await import('/tests/cloud/auth-browser-fixture.ts')).signInGoogle(email),email);
  if (grant) { await role(uid); await expect(page.locator(originInput)).toBeEnabled(); }
  return uid;
}
async function publish(page:Page) {
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#cloud-publish').click();
  await expect(page.locator('#cloud-status')).toContainText('公開しました');
}
async function setupPlayer(page:Page, useClock=false) {
  await page.route('https://fonts.googleapis.com/**',route=>route.fulfill({body:''}));
  await page.route('https://www.youtube.com/iframe_api',route=>route.fulfill({body:api}));
  await page.addInitScript(()=>localStorage.setItem('hey-rhythm-settings-v1',JSON.stringify({
    sound:false,noteOffset:new URLSearchParams(location.search).has('preview')?250:0,
  })));
  if (useClock) {
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now()+1000));
  }
}
async function checkFirstNote(page:Page, timeMs:number) {
  await expect.poll(()=>page.evaluate(()=>Boolean((window as any).testVideo))).toBe(true);
  await page.clock.runFor(100);
  await page.locator('#play-start').click();
  await page.clock.runFor(timeMs-80);
  await expect(page.locator('#score')).toHaveText('0');
  await page.clock.runFor(160);
  await expect(page.locator('#score')).toHaveText('1,968');
}
test.beforeEach(async ({page}) => {
  const response=await fetch(`${base}/emulator/v1/projects/demo-hey-rtm/databases/(default)/documents`,{method:'DELETE'});
  expect(response.ok).toBe(true);
  await setupPlayer(page);
  await page.goto('/admin.html');await expect(page.locator('#google-login')).toBeEnabled();
});
test('uses the Google sign-in button and popup before checking the administrator role',async({page})=>{
  test.skip(process.env.RUN_GOOGLE_NETWORK !== '1','Requires the real Google helper at apis.google.com; the cloud network returns CONNECT 403. Set RUN_GOOGLE_NETWORK=1 where Google is reachable.');
  const popupPromise=page.waitForEvent('popup');await page.locator('#google-login').click();const popup=await popupPromise;
  await expect(popup).toHaveURL(/127\.0\.0\.1:9099\/emulator\/auth\/handler/);
  await popup.getByText('Add new account',{exact:false}).click();
  await popup.locator('#email-input').fill(`popup-${crypto.randomUUID()}@example.test`);
  await popup.locator('#display-name-input').fill('Popup test');
  await popup.locator('#sign-in').click();
  await expect(page.locator('#login-status')).toContainText('編集権限がありません');
  await expect(page.locator(originInput)).toHaveCount(0);
});
test('keeps the editor and video unloaded until Google identity and server role both allow access',async({page})=>{
  const requests:string[]=[];page.on('request',request=>requests.push(request.url()));
  const uid=await signIn(page,false);
  await expect(page.locator('#login-status')).toContainText('編集権限がありません');
  await expect(page.locator('#admin-account-id')).toContainText(uid);
  await expect(page.locator(originInput)).toHaveCount(0);
  expect(requests.some(url=>url.includes('admin-timing-template')||url.includes('youtube.com'))).toBe(false);
  await role(uid);await expect(page.locator(originInput)).toHaveValue('7.650');
  await expect(page.getByRole('heading',{name:'譜面の再生確認'})).toBeVisible();
  await expect(page.locator('#note-count')).toHaveText('508 NOTES');
  await expect(page.locator('#record-toggle,#import-chart,#import-midi,#timeline')).toHaveCount(0);
  expect(requests.some(url=>url.includes('admin-timing-template'))).toBe(true);
});
test('saves drafts privately, publishes explicitly, and serves the new timing to anonymous players',async({page,browser})=>{
  test.setTimeout(60000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  const chart=parseChart(readFileSync(new URL('../../src/charts/smg005.json',import.meta.url),'utf8'),true,DEFAULT_SONG);
  const old=await chartTimingSource(DEFAULT_SONG.id,{...chart,notes:chart.notes.slice(0,1)});
  await seed('draftCharts/'+DEFAULT_SONG.id,{originNs:15000000000});
  await seed('publishedCharts/'+DEFAULT_SONG.id,{json:old.json});
  await seed('publishedCharts/'+old.documentId,{...timingData(old,'normal',timingNanoseconds(15)),revision:1});
  await signIn(page);
  await expect(page.locator(originInput)).toHaveValue('7.650');
  await page.locator(originInput).fill('8.150');await page.locator(originInput).blur();
  await page.locator('#cloud-save').click();await expect(page.locator('#cloud-status')).toContainText('版 1');
  const playerContext=await browser.newContext(),player=await playerContext.newPage();
  await setupPlayer(player,true);
  await player.goto('http://127.0.0.1:4184/game.html?mode=demo');
  await expect(player.locator('#chart-info')).toContainText('508 NOTES');
  await checkFirstNote(player,7650);
  await page.reload();await expect(page.locator(originInput)).toHaveValue('8.150');
  await publish(page);
  await player.reload();await expect(player.locator('#chart-info')).toContainText('508 NOTES');
  await checkFirstNote(player,8150);
  await page.locator('#alignment-reset').click();await expect(page.locator(originInput)).toHaveValue('7.650');
  await publish(page);
  await player.reload();await checkFirstNote(player,7650);
  expect(errors).toEqual([]);await playerContext.close();
});
test('shows the current published timing and can recover a legacy origin without importing legacy notes',async({page})=>{
  const chart=parseChart(readFileSync(new URL('../../src/charts/smg005.json',import.meta.url),'utf8'),true,DEFAULT_SONG);
  const midi=await chartTimingSource(DEFAULT_SONG.id,chart);
  const oldPath=DEFAULT_SONG.id;
  const legacy=(seconds:number)=>({
    schemaVersion:1,songId:oldPath,videoId:chart.videoId,
    json:JSON.stringify(applyChartTiming({...chart,notes:chart.notes.slice(0,1)},timingNanoseconds(seconds))),
    noteCount:1,revision:1,
  });
  await seed('draftCharts/'+oldPath,legacy(8.4));
  await seed('publishedCharts/'+oldPath,legacy(8.25));
  await seed('publishedCharts/'+midi.documentId,{...timingData(midi,'normal',timingNanoseconds(8.05)),revision:1});
  await signIn(page);
  const published=page.locator('#published-timing-info');
  await expect(page.locator(originInput)).toHaveValue('8.050');
  await expect(published).toHaveText('現在の公開位置 8.050秒');
  await expect(page.getByRole('button',{name:'以前の下書き位置（8.400秒）を使う'})).toBeVisible();
  await page.getByRole('button',{name:'以前の公開位置（8.250秒）を使う'}).click();
  await expect(page.locator(originInput)).toHaveValue('8.250');
  await expect(page.locator('#note-count')).toHaveText('508 NOTES');
  await expect(page.locator('#cloud-status')).toContainText('未保存');
  await expect(published).toHaveText('現在の公開位置 8.050秒');
  const adminHeaders={authorization:'Bearer owner'};
  expect((await fetch(`${documents}/draftCharts/${midi.documentId}`,{headers:adminHeaders})).status).toBe(404);
  await publish(page);
  await expect(published).toHaveText('現在の公開位置 8.250秒');
  await page.reload();
  await expect(page.locator(originInput)).toHaveValue('8.250');
  await expect(published).toHaveText('現在の公開位置 8.250秒');
  const previous=await fetch(`${documents}/publishedCharts/${oldPath}`,{headers:adminHeaders});
  expect((await previous.json()).fields.json.stringValue).toBe(legacy(8.25).json);
});
test('adjusts only the selected difficulty and declines to replace an unsaved timing when asked',async({page})=>{
  await signIn(page);await page.locator('#admin-difficulty').selectOption('easy');
  await expect(page.locator('#note-count')).toHaveText('275 NOTES');
  const current=Number(await page.locator(originInput).inputValue());
  await page.locator('#alignment-plus-100').click();
  const adjusted=(current+.1).toFixed(3);
  await expect(page.locator(originInput)).toHaveValue(adjusted);
  page.once('dialog',dialog=>dialog.dismiss());await page.locator('#admin-difficulty').selectOption('normal');
  await expect(page.locator('#admin-difficulty')).toHaveValue('easy');
  await publish(page);
  await page.locator('#admin-difficulty').selectOption('normal');await expect(page.locator('#note-count')).toHaveText('508 NOTES');
  await expect(page.locator(originInput)).toHaveValue('7.650');
  await page.locator('#admin-difficulty').selectOption('easy');await expect(page.locator(originInput)).toHaveValue(adjusted);
});
test('refuses stale saves and removes the editor when its administrator role is revoked',async({page,browser})=>{
  const uid=await signIn(page);await page.locator('#cloud-save').click();
  await expect(page.locator('#cloud-status')).toContainText('版 1');
  const secondContext=await browser.newContext(),second=await secondContext.newPage();
  await second.goto('http://127.0.0.1:4184/admin.html');await expect(second.locator('#google-login')).toBeEnabled();await signIn(second);
  await page.locator('#alignment-plus-100').click();await page.locator('#cloud-save').click();
  await expect(page.locator('#cloud-status')).toContainText('版 2');
  await second.locator('#cloud-save').click();await expect(second.locator('#cloud-status')).toContainText('別の編集が保存されています');
  await role(uid,false);await expect(page.locator(originInput)).toHaveCount(0);
  await expect(page.locator('#admin-preview-content iframe')).toHaveCount(0);
  await expect(page.locator('#login-status')).toContainText('編集権限がありません');
  await secondContext.close();
});
test('shows preview immediately, plays unsaved timing, and replaces the player when switching songs',async({page,browser})=>{
  const rankingRequests:string[]=[];page.on('request',request=>{if(request.url().includes('/api/ranking.php'))rankingRequests.push(request.url());});
  await page.evaluate(async()=>{
    localStorage.setItem('hey-rhythm-settings-v1',JSON.stringify({sound:false,noteOffset:250}));
    const {Renderer}=await import('/src/renderer.ts'), flash=Renderer.prototype.flash;
    (window as any).previewFlashes=[];
    Renderer.prototype.flash=function(lane,now,kind){(window as any).previewFlashes.push(lane);return flash.call(this,lane,now,kind);};
  });
  await signIn(page);
  const url=page.url();
  await expect(page.locator('#admin-preview-content iframe')).toBeVisible();
  await expect(page.locator('#admin-preview-canvas')).toBeVisible();
  await expect(page.locator('#admin-preview-play')).toBeEnabled();
  expect(await page.evaluate(()=>(window as any).testVideo.getPlayerState())).toBe(-1);
  await page.locator('#alignment-plus-100').click();
  await expect(page).toHaveURL(url);
  await expect(page.locator('#cloud-status')).toContainText('未保存');
  await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+1000));
  await page.locator('#admin-preview-play').click();
  await page.clock.runFor(7700);
  expect(await page.evaluate(()=>(window as any).previewFlashes)).toEqual([]);
  await page.clock.runFor(110);
  expect(await page.evaluate(()=>(window as any).previewFlashes)).toEqual([5]);
  await page.locator('#admin-preview-play').click();
  await expect(page.locator('#admin-preview-play')).toHaveText('現在位置から再生');
  await page.clock.resume();
  await expect(page.locator('#admin-preview-content iframe')).toBeVisible();
  await page.evaluate(()=>(window as any).testVideo.options.events.onError({data:5}));
  await expect(page.locator('#admin-preview-play')).toBeDisabled();
  await page.locator('#admin-preview-retry').click();
  await expect(page.locator('#admin-preview-play')).toBeEnabled();
  await expect(page.locator('#admin-preview-content iframe')).toHaveCount(1);
  await expect(page.locator(originInput)).toHaveValue('7.750');
  await expect(page).toHaveURL(url);
  await page.evaluate(()=>{
    (window as any).testVideo.destroy=()=>{ (window as any).previousPreviewDestroyed=true; };
  });
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#admin-song').selectOption('biscuit-case');
  await expect(page.locator('#admin-preview-play')).toBeEnabled();
  await expect(page.locator('#admin-preview-content iframe')).toHaveCount(1);
  expect(await page.evaluate(()=>(window as any).previousPreviewDestroyed)).toBe(true);
  expect(await page.evaluate(()=>(window as any).testVideo.options.videoId)).toBe('JUsGoi24rug');
  expect(await page.evaluate(()=>(window as any).testVideo.getPlayerState())).toBe(-1);
  expect(rankingRequests).toEqual([]);
  const publicContext=await browser.newContext(),publicPage=await publicContext.newPage();
  await publicPage.goto('http://127.0.0.1:4184/game.html?preview=1');await expect(publicPage).toHaveURL(/admin.html/);
  await expect(publicPage.locator('#google-login')).toBeEnabled();
  await publicContext.close();
});
