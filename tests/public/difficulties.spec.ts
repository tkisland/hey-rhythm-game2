import {searchSongs} from '../browser/menu-search';
import {SONGS} from '../../src/songs';
import {test,expect} from '@playwright/test';
import {api, installVideoTestClock} from '../browser/mock-video';

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('hey-rhythm-settings-v1',JSON.stringify({sound:false})));
  await page.route('https://firestore.googleapis.com/**',r=>r.fulfill({status:404,body:'{}'}));
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:''}));
  await page.route('https://www.youtube.com/iframe_api',r=>r.fulfill({body:api}));
});
test('songs with one public chart link directly to play and demo and hide the level in the play HUD',async({page})=>{
  await page.goto('/');
  for(const song of SONGS.map(song=>song.id)){
    const card=page.locator(`[data-song="${song}"]`);
    await expect(card.locator('.song-difficulty')).toHaveCount(0);
    await expect(card.locator('.song-play')).toHaveAttribute('href',`./game.html?song=${song}`);
    await expect(card.locator('.song-demo')).toHaveAttribute('href',`./game.html?song=${song}&mode=demo`);
  }
  await page.locator('[data-song="biscuit-case"] .song-play').click();await expect(page.locator('#restart')).toBeEnabled();
  await expect(page.locator('#song-difficulty')).toBeHidden();
  await expect(page.locator('#stage-song-title')).toHaveText('ビスケットケース');
  await expect(page.locator('#chart-info')).toContainText('753 NOTES');
});
test('unknown difficulty and song links return to selection before loading YouTube',async({page})=>{
  const youtube:string[]=[];page.on('request',request=>{if(request.url().includes('youtube.com'))youtube.push(request.url());});
  await page.goto('/game.html?difficulty=expert');await expect(page).toHaveURL(/missing-difficulty=1/);
  await expect(page.locator('#menu-notice')).toContainText('難易度');
  await page.goto('/game.html?song=missing&difficulty=easy');await expect(page).toHaveURL(/missing-song=1/);
  expect(youtube).toEqual([]);
});

test('unpublished difficulty URLs cannot load YouTube and rankings fall back to the public chart',async({page})=>{
  test.slow(); // Each song adds four full page navigations to this test.
  const youtube:string[]=[];page.on('request',request=>{if(request.url().includes('youtube.com'))youtube.push(request.url());});
  const boards:Array<[string|null,string|null]>=[];
  await page.route('**/api/ranking.php?*',route=>{
    const query=new URL(route.request().url()).searchParams;
    if(query.get('action')==='status')return route.fulfill({json:{ok:true,enabled:true}});
    boards.push([query.get('songId'),query.get('difficulty')]);
    return route.fulfill({json:{ok:true,entries:[]}});
  });
  for(const song of SONGS.map(song=>song.id))for(const level of ['easy','hard']) {
    await page.goto(`/game.html?song=${song}&difficulty=${level}`);
    await expect(page).toHaveURL(/unavailable-song=1/);
    await expect(page.locator('#menu-notice')).toContainText('準備中');
    await page.goto(`/rankings.html?song=${song}&difficulty=${level}`);
    await expect(page.locator('#ranking-difficulty-filter')).toBeHidden();
    await expect(page.locator('#ranking-page-status')).toContainText('まだ記録がありません');
    await expect(page).toHaveURL(`/rankings.html?song=${song}&difficulty=normal`);
    await expect(page.locator('#ranking-play')).toHaveAttribute('href',`./game.html?song=${song}`);
    expect(boards.at(-1)).toEqual([song,'normal']);
  }
  expect(youtube).toEqual([]);
});

test('selects PLAYFUL ROMANTIC with the supplied video and 547-note normal chart',async({page})=>{
  await page.goto('/');await expect(page.locator('#song-count')).toHaveText(`${SONGS.length}曲 / 全${SONGS.length}曲`);
  await searchSongs(page,'PLAYFUL ROMANTIC');
  const card=page.locator('[data-song="playful-romantic"]');
  await expect(page.locator('.song-card')).toHaveCount(1);
  await expect(card.locator('.song-meta')).toHaveText('98 → 195 → 196 BPM · 547 NOTES');
  await expect(card.locator('.song-demo')).toHaveAttribute('href','./game.html?song=playful-romantic&mode=demo');
  await card.locator('.song-play').click();await expect(page.locator('#restart')).toBeEnabled();
  await expect(page).toHaveURL(/game.html\?song=playful-romantic$/);
  await expect(page.locator('#song-title')).toHaveText('PLAYFUL ROMANTIC');
  expect(await page.evaluate(()=>(window as any).testVideo.options.videoId)).toBe('94DtjMOtbP4');
  await expect(page.locator('#song-difficulty')).toBeHidden();
  await expect(page.locator('#chart-info')).toContainText('547 NOTES');
});

test('selects Happy Go Round with the supplied video and 678-note normal chart',async({page})=>{
  await page.goto('/');await expect(page.locator('#song-count')).toHaveText(`${SONGS.length}曲 / 全${SONGS.length}曲`);
  await searchSongs(page,'Happy Go Round');const card=page.locator('[data-song="happy-go-round"]');
  await expect(page.locator('.song-card')).toHaveCount(1);
  await expect(card.locator('.song-meta')).toHaveText('220 BPM · 678 NOTES');
  await expect(card.locator('.song-demo')).toHaveAttribute('href','./game.html?song=happy-go-round&mode=demo');
  await card.locator('.song-play').click();await expect(page.locator('#restart')).toBeEnabled();
  await expect(page).toHaveURL(/game.html\?song=happy-go-round$/);
  await expect(page.locator('#song-title')).toHaveText('Happy Go Round');
  expect(await page.evaluate(()=>(window as any).testVideo.options.videoId)).toBe('y5Qz8PcPhYs');
  await expect(page.locator('#song-difficulty')).toBeHidden();await expect(page.locator('#chart-info')).toContainText('678 NOTES');
});

test('selects POJI POJI GO with the supplied video and 780-note normal chart',async({page})=>{
  await page.goto('/');await expect(page.locator('#song-count')).toHaveText(`${SONGS.length}曲 / 全${SONGS.length}曲`);
  await searchSongs(page,'POJI POJI GO');const card=page.locator('[data-song="poji-poji-go"]');
  await expect(page.locator('.song-card')).toHaveCount(1);
  await expect(card.locator('.song-meta')).toHaveText('195 BPM · 780 NOTES');
  await expect(card.locator('.song-demo')).toHaveAttribute('href','./game.html?song=poji-poji-go&mode=demo');
  await card.locator('.song-play').click();await expect(page.locator('#restart')).toBeEnabled();
  await expect(page).toHaveURL(/game.html\?song=poji-poji-go$/);
  await expect(page.locator('#song-title')).toHaveText('POJI POJI GO');
  expect(await page.evaluate(()=>(window as any).testVideo.options.videoId)).toBe('F0bagOeDMFc');
  await expect(page.locator('#song-difficulty')).toBeHidden();await expect(page.locator('#chart-info')).toContainText('780 NOTES');
});

test('selects Yozora With You with the supplied video and 500-note normal chart',async({page})=>{
  await page.goto('/');await expect(page.locator('#song-count')).toHaveText(`${SONGS.length}曲 / 全${SONGS.length}曲`);
  await searchSongs(page,'夜空ウィズユー');const card=page.locator('[data-song="yozora-with-you"]');
  await expect(page.locator('.song-card')).toHaveCount(1);
  await expect(card.locator('.song-meta')).toHaveText('200 BPM · 500 NOTES');
  await expect(card.locator('.song-demo')).toHaveAttribute('href','./game.html?song=yozora-with-you&mode=demo');
  await card.locator('.song-play').click();await expect(page.locator('#restart')).toBeEnabled();
  await expect(page).toHaveURL(/game.html\?song=yozora-with-you$/);
  await expect(page.locator('#song-title')).toHaveText('夜空ウィズユー');
  expect(await page.evaluate(()=>(window as any).testVideo.options.videoId)).toBe('5Z6C4Zhbkl0');
  await expect(page.locator('#song-difficulty')).toBeHidden();await expect(page.locator('#chart-info')).toContainText('500 NOTES');
});

test('selects Hey!Yummy! at the supplied video with 557 normal notes', async ({page}) => {
  await page.goto('/');
  await searchSongs(page, 'Hey!Yummy!');
  const card = page.locator('[data-song="hey-yummy"]');
  await expect(card.locator('.song-meta')).toHaveText('150 BPM · 557 NOTES');
  await card.locator('.song-play').click();
  await expect(page).toHaveURL(/game\.html\?song=hey-yummy$/);
  await expect(page.locator('#restart')).toBeEnabled();
  await expect(page.locator('#song-title')).toHaveText('Hey!Yummy!');
  await expect(page.locator('#song-difficulty')).toBeHidden();
  await expect(page.locator('#chart-info')).toHaveText('150 BPM · 557 NOTES');
  expect(await page.evaluate(() => (window as any).testVideo.options.videoId)).toBe('5c1vfetSi8E');
});

test('selects LOOK!! with the supplied video and 521-note normal chart', async ({page}) => {
  await page.goto('/');
  await searchSongs(page, 'LOOK!!');
  const card = page.locator('[data-song="look"]');
  await expect(card.locator('.song-meta')).toHaveText('125 BPM · 521 NOTES');
  await card.locator('.song-play').click();
  await expect(page).toHaveURL(/game\.html\?song=look$/);
  await expect(page.locator('#restart')).toBeEnabled();
  await expect(page.locator('#song-title')).toHaveText('LOOK!!');
  await expect(page.locator('#song-difficulty')).toBeHidden();
  await expect(page.locator('#chart-info')).toHaveText('125 BPM · 521 NOTES');
  expect(await page.evaluate(() => (window as any).testVideo.options.videoId)).toBe('vibCuo-dj6c');
});

test('selects BABY BABY BABY with the supplied video and 667-note normal chart', async ({page}) => {
  await page.goto('/');
  await searchSongs(page, 'BABY BABY BABY');
  const card = page.locator('[data-song="baby-baby-baby"]');
  await expect(card.locator('.song-meta')).toHaveText('200 BPM · 667 NOTES');
  await card.locator('.song-play').click();
  await expect(page).toHaveURL(/game\.html\?song=baby-baby-baby$/);
  await expect(page.locator('#restart')).toBeEnabled();
  await expect(page.locator('#song-title')).toHaveText('BABY BABY BABY');
  await expect(page.locator('#song-difficulty')).toBeHidden();
  await expect(page.locator('#chart-info')).toHaveText('200 BPM · 667 NOTES');
  expect(await page.evaluate(() => (window as any).testVideo.options.videoId)).toBe('wBlGw7de43g');
});

test('selects カラフルポップレジスタンス and judges its first hold from video time zero', async ({page}) => {
  await installVideoTestClock(page);
  await page.goto('/');
  await searchSongs(page, 'カラフルポップレジスタンス');
  const card = page.locator('[data-song="colorful-pop-resistance"]');
  await expect(card.locator('.song-meta')).toHaveText('156 BPM · 577 NOTES');
  await card.locator('.song-play').click();
  await expect(page).toHaveURL(/game\.html\?song=colorful-pop-resistance$/);
  await expect(page.locator('#play-start')).toBeEnabled();
  expect(await page.evaluate(() => (window as any).testVideo.options.videoId)).toBe('6-DZ0J0YqE8');
  await expect(page.locator('#song-title')).toHaveText('カラフルポップレジスタンス');
  await expect(page.locator('#song-difficulty')).toBeHidden();
  await expect(page.locator('#chart-info')).toHaveText('156 BPM · 577 NOTES');
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.locator('#play-start').click();
  await expect.poll(() => page.evaluate(() => (window as any).testVideo.getPlayerState())).toBe(1);
  expect(await page.evaluate(() => (window as any).testVideo.getCurrentTime())).toBe(0);
  await page.keyboard.down('s');
  const firstJudgement = page.locator('#judgement-0 .judgement-label');
  await expect(firstJudgement).toHaveText('HOLD');
  await page.clock.runFor(1346);
  await page.keyboard.up('s');
  await expect(firstJudgement).toHaveText('PERFECT');
});

test('selects MAGNET and judges the first note at 4.5 seconds', async ({page}) => {
  await installVideoTestClock(page);
  await page.goto('/');
  await searchSongs(page, 'MAGNET');
  const card = page.locator('[data-song="magnet"]');
  await expect(card.locator('.song-meta')).toHaveText('143 BPM · 630 NOTES');
  await card.locator('.song-play').click();
  await expect(page).toHaveURL(/game\.html\?song=magnet$/);
  await expect(page.locator('#play-start')).toBeEnabled();
  await expect(page.locator('#song-title')).toHaveText('MAGNET');
  await expect(page.locator('#song-difficulty')).toBeHidden();
  expect(await page.evaluate(() => (window as any).testVideo.options.videoId)).toBe('1U2GKdo1yMI');
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  await page.locator('#play-start').click();
  await expect.poll(() => page.evaluate(() => (window as any).testVideo.getPlayerState())).toBe(1);
  expect(await page.evaluate(() => (window as any).testVideo.getCurrentTime())).toBe(0);
  await page.clock.runFor(4500);
  await page.keyboard.press('l');
  await expect(page.locator('#judgement-5 .judgement-label')).toHaveText('PERFECT');
});
