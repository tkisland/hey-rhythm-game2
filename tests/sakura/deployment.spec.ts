import {SONGS} from '../../src/songs';
import {test,expect} from '@playwright/test';
import {api} from '../browser/mock-video';

test.beforeEach(async({page})=>{
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:''}));
  await page.route('https://www.youtube.com/iframe_api',r=>r.fulfill({body:api}));
  // Keep these deployment checks independent from live Firebase availability.
  await page.route('https://firestore.googleapis.com/**',r=>r.fulfill({status:404,body:'{}'}));
  await page.addInitScript(()=>{
    localStorage.setItem('hey-rhythm-onboarding-v1',JSON.stringify({seen:true,tutorial:true,timing:true}));
    localStorage.setItem('hey-rhythm-settings-v1',JSON.stringify({sound:false}));
  });
});

test('FTP output serves all registered songs, settings and administrator entry beneath /rhythm/',async({page})=>{
  const errors:string[]=[],badAssets:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',response=>{
    const url=new URL(response.url());
    if(url.origin==='http://127.0.0.1:4185' && response.status()>=400)badAssets.push(url.pathname);
  });
  await page.goto('./');await expect(page.locator('.song-card')).toHaveCount(SONGS.length);
  await page.locator('#settings-toggle').click();await expect(page.locator('#settings-panel')).toBeVisible();
  await page.locator('#settings-close').click();
  for(const {id,title,videoId} of SONGS){
    await page.locator(`[data-song="${id}"] .song-play`).click();
    await expect(page).toHaveURL(new RegExp(`/rhythm/game.html\\?song=${id}$`));
    await expect(page.locator('#restart')).toBeEnabled();await expect(page.locator('#song-title')).toHaveText(title);
    expect(await page.evaluate(()=>(window as any).testVideo.options.videoId)).toBe(videoId);
    expect(await page.evaluate(()=>(window as any).testVideo.options.playerVars.origin)).toBe('http://127.0.0.1:4185');
    await page.locator('#play-start').click();await expect(page.locator('#player-status')).toContainText('MVと同期してプレイ中');
    await page.locator('.wordmark').click();await expect(page).toHaveURL('http://127.0.0.1:4185/rhythm/');
  }
  await page.getByRole('link',{name:'管理者ログイン'}).click();await expect(page).toHaveURL(/\/rhythm\/admin.html$/);
  expect(errors).toEqual([]);expect(badAssets).toEqual([]);
});

test('links to the site information and identifies the game as fan-made',async({page})=>{
  await page.goto('./');
  await expect(page.locator('header').getByText('非公式ファンメイド',{exact:true})).toBeVisible();
  await page.locator('footer').getByRole('link',{name:'このサイトについて'}).click();
  await expect(page).toHaveURL(/\/rhythm\/about.html$/);
  await expect(page.getByRole('heading',{name:'データの取り扱い'})).toBeVisible();
  await expect(page.getByRole('link',{name:'@zdugngn'})).toHaveAttribute('href','https://x.com/zdugngn');
  await page.getByRole('link',{name:'選曲へ'}).click();
  await expect(page).toHaveURL(/\/rhythm\/$/);
  await page.locator('.song-play').first().click();
  await expect(page.locator('header').getByText('非公式ファンメイド',{exact:true})).toBeVisible();
  await expect(page.locator('#song-artist')).toContainText('YouTube公式MV');
});

test('static metadata and OGP image use the Sakura address without requiring JavaScript',async({request})=>{
  for(const [file,imageFile] of [['index.html','ogp-v3.png'],['game.html','ogp-v2.png']]){
    const response=await request.get(file);expect(response.status()).toBe(200);
    const html=await response.text(),canonical=file==='index.html'?'https://hey.jpn.org/rhythm/':`https://hey.jpn.org/rhythm/${file}`;
    expect(html).toContain(`<link rel="canonical" href="${canonical}"`);
    expect(html).toContain(`<meta property="og:url" content="${canonical}"`);
    const imageUrl=`https://hey.jpn.org/rhythm/${imageFile}`;
    expect(html).toContain(`<meta property="og:image" content="${imageUrl}"`);
    expect(html).toContain(`<meta name="twitter:image" content="${imageUrl}"`);
    expect(html).not.toMatch(/テスト版|試作|プロトタイプ/);
    expect(html).not.toContain('tkisland.github.io');expect(html).not.toContain('/src/');
    const image=await request.get(imageFile);expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toContain('image/png');
    const png=await image.body();
    expect(png.subarray(0,8).toString('hex')).toBe('89504e470d0a1a0a');
    expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([1200,630]);
  }
  // Local-only editing pages must not be included in the FTP upload.
  expect((await request.get('editor.html')).status()).toBe(404);
});
