import {expect,test} from '@playwright/test';
import {api,installVideoTestClock} from '../browser/mock-video';

const base='http://127.0.0.1:4182';
const current='super-mommy-girls',next='magnet';
const time=new Date('2027-01-14T14:59:00Z');
const midnight=new Date('2027-01-14T15:00:00Z');
const week=7*86400000;
test.skip(process.env.VITE_SONG_UNLOCKS!=='true','Run with VITE_SONG_UNLOCKS=true to test a campaign build.');

test.beforeEach(async({page})=>{
  await page.route('https://fonts.googleapis.com/**',route=>route.fulfill({body:''}));
  await page.route('https://i.ytimg.com/**',route=>route.fulfill({status:404,body:''}));
  await page.route('https://firestore.googleapis.com/**',route=>route.fulfill({status:404,body:'{}'}));
  await page.route('https://www.youtube.com/iframe_api',route=>route.fulfill({body:api}));
  await page.route('**/api/difficulty.php',route=>route.fulfill({json:{ok:true,ratings:[]}}));
  await page.route('**/api/ranking.php**',route=>route.fulfill({json:{ok:true,enabled:false}}));
  await page.addInitScript(()=>localStorage.setItem('hey-rhythm-onboarding-v1',JSON.stringify({seen:true,tutorial:true,timing:true})));
});

test('shows only available songs, updates progress and adds new releases to the next daily rotation',async({page})=>{
  let released=false;
  const dayAfter=Date.parse('2027-01-15T12:00:00+09:00');
  let currentTime=time.getTime();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await installVideoTestClock(page,time);
  await page.clock.pauseAt(new Date(time.getTime()+1000));
  await page.route('**/api/song-unlocks.php',route=>route.fulfill({json:{
    ok:true,enabled:true,songIds:released?[current,next]:[current],
    dailySongIds:currentTime<midnight.getTime()?[current]:[current,next],
    newSongIds:released && currentTime<time.getTime()+week?[next]:[],
    remainingPlays:released?null:1,nextReleaseAt:null,
  }}));
  await page.goto(base+'/');
  await expect(page.locator('.song-card')).toHaveCount(1);
  await expect(page.locator('.song-new:visible')).toHaveCount(0);
  await expect(page.locator('#song-unlock-progress')).toHaveText('次の曲の解禁まで、みんなであと1プレイ');
  const announcement=page.locator('#song-unlock-announcement');
  await expect(announcement).toBeEmpty();
  await expect(page.locator('#daily-song')).toHaveAttribute('href',new RegExp(current));
  await page.getByRole('button',{name:'曲を検索'}).click();
  await page.locator('#song-search').fill('MAGNET');
  await expect(page.locator('.song-card')).toHaveCount(0);
  released=true;
  await page.clock.fastForward(31000);
  const newCard=page.locator(`[data-song="${next}"]`);
  await expect(newCard.getByText('NEW',{exact:true})).toBeVisible();
  await expect(announcement.getByText('新曲解禁！')).toBeVisible();
  await expect(announcement.getByRole('link',{name:'MAGNET'})).toHaveAttribute('href',/game\.html\?song=magnet/);
  expect(await announcement.locator('.song-unlock-celebration').evaluate(panel=>getComputedStyle(panel,'::before').animationName)).toBe('song-unlock-lights');
  await announcement.getByRole('button',{name:'閉じる'}).click();
  await expect(page.locator('#song-search-toggle')).toBeFocused();
  await expect(page.locator('#song-unlock-progress')).toBeHidden();
  await expect(page.locator('#daily-song')).toHaveAttribute('href',new RegExp(current));
  currentTime=dayAfter;
  await page.clock.fastForward(dayAfter-time.getTime()-32000);
  await expect(announcement).toBeEmpty();
  const roster=[current,next];
  const day=Math.floor((dayAfter+9*3600000)/86400000);
  await expect(page.locator('#daily-song')).toHaveAttribute('href',new RegExp(roster[day%2]));
  const play=newCard.getByRole('link',{name:'プレイ',exact:true});
  await play.focus();
  currentTime+=week;
  await page.clock.fastForward(week);
  await expect(newCard.getByText('NEW',{exact:true})).toBeHidden();
  await expect(play).toBeFocused();
  await page.evaluate(song=>{sessionStorage.setItem('hey-rhythm-last-random-song-v1',song);},current);
  await page.reload();
  await expect(announcement).toBeEmpty();
  await page.locator('#random-song').click();
  await expect(page).toHaveURL(new RegExp(`game.html\\?song=${next}`));
});

test('announces unlocks discovered on return once and supports reduced motion',async({page})=>{
  const earlier='look',second='baby-baby-baby';
  let released=false;
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/api/song-unlocks.php',route=>route.fulfill({json:{
    ok:true,enabled:true,songIds:released?[current,earlier,second,next]:[current,earlier],
    dailySongIds:[current],newSongIds:released?[earlier,second,next]:[earlier],
    remainingPlays:released?null:2,nextReleaseAt:null,
  }}));
  await page.goto(base+'/');
  const announcement=page.locator('#song-unlock-announcement');
  await expect(page.locator(`[data-song="${earlier}"] .song-new`)).toBeVisible();
  await expect(announcement).toBeEmpty();
  released=true;
  await page.reload();
  await expect(announcement.getByRole('link')).toHaveCount(2);
  await expect(announcement.getByRole('link',{name:'BABY BABY BABY'})).toHaveAttribute('href',/song=baby-baby-baby/);
  await expect(announcement.getByRole('link',{name:'MAGNET'})).toBeVisible();
  await expect(announcement.getByRole('link',{name:'LOOK!!'})).toHaveCount(0);
  expect(await announcement.locator('.song-unlock-celebration').evaluate(panel=>getComputedStyle(panel,'::before').animationName)).toBe('none');
  await page.reload();
  await expect(page.locator(`[data-song="${next}"] .song-new`)).toBeVisible();
  await expect(announcement).toBeEmpty();
});

test('blocks direct play or demonstration and omits the locked song from rankings',async({page})=>{
  await page.route('**/api/song-unlocks.php',route=>route.fulfill({json:{
    ok:true,enabled:true,songIds:[current],dailySongIds:[current],remainingPlays:2,nextReleaseAt:null,
  }}));
  let playerRequests=0;
  await page.route('https://www.youtube.com/iframe_api',route=>{playerRequests++;return route.fulfill({body:api});});
  for(const mode of ['', '&mode=demo']){
    await page.goto(base+`/game.html?song=${next}${mode}`);
    await expect(page).toHaveURL(/locked-song=1/);
    await expect(page.locator('#menu-notice')).toContainText('まだ解禁されていません');
  }
  await page.goto(base+`/rankings.html?song=${next}`);
  await expect(page.locator('#ranking-song option')).toHaveCount(1);
  await expect(page.locator('#ranking-song')).toHaveValue(current);
  expect(playerRequests).toBe(0);

  await page.route('**/api/song-unlocks.php',route=>route.fulfill({status:503,body:'{}'}));
  await page.goto(base+`/game.html?song=${next}`);
  await expect(page).toHaveURL(/unlock-unavailable=1/);
  await expect(page.locator('.song-play')).toHaveCount(0);
  expect(playerRequests).toBe(0);
});
