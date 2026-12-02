import {expect,it} from 'vitest';
import {findDifficulty,cloudChartPath} from '../src/difficulties';
import {DEFAULT_SONG,songStorageKey,songUrl} from '../src/songs';
import {bundledChart} from '../src/bundled-charts';
import {chartOrigin,chartTimingSource,timingNanoseconds} from '../src/chart-timing';
import {timingData,parseCloudTiming} from '../src/cloud-timing';

it('keeps old URLs, storage and publications as normal and isolates additional levels',()=>{
  expect(findDifficulty(null)).toBe('normal');expect(findDifficulty('normal')).toBe('normal');expect(findDifficulty('unknown')).toBeUndefined();
  expect(songUrl(DEFAULT_SONG,'game')).toBe('./game.html?song=super-mommy-girls');
  expect(songUrl(DEFAULT_SONG,'game',false,'hard')).toContain('difficulty=hard');
  expect(songStorageKey('draft',DEFAULT_SONG)).toBe('draft');expect(songStorageKey('draft',DEFAULT_SONG,'easy')).toBe('draft:easy');
  expect(cloudChartPath('publishedCharts',DEFAULT_SONG.id,'normal')).toEqual(['publishedCharts',DEFAULT_SONG.id]);
  expect(cloudChartPath('publishedCharts',DEFAULT_SONG.id,'hard')).toEqual(['publishedCharts',DEFAULT_SONG.id,'difficulties','hard']);
  expect(bundledChart(DEFAULT_SONG,'normal')?.notes.length).toBeGreaterThan(0);
  expect(bundledChart(DEFAULT_SONG,'easy')!.notes.length).toBeGreaterThan(0);expect(bundledChart(DEFAULT_SONG,'hard')!.notes.length).toBeGreaterThan(0);
  expect(bundledChart({...DEFAULT_SONG,charts:undefined},'easy')).toBeNull();
});
it('scopes saved timing to its bundled chart and difficulty',async()=>{
  const normal=await chartTimingSource(DEFAULT_SONG.id,bundledChart(DEFAULT_SONG)!);
  const easy=await chartTimingSource(DEFAULT_SONG.id,bundledChart(DEFAULT_SONG,'easy')!);
  const draft={...timingData(easy,'easy',timingNanoseconds(chartOrigin(easy.chart))),revision:1};
  expect(parseCloudTiming(draft,easy,'easy').chart).toEqual(easy.chart);
  expect(()=>parseCloudTiming(draft,normal,'normal')).toThrow();
  expect(()=>parseCloudTiming(draft,easy,'hard')).toThrow();
  expect(normal.documentId).not.toBe(easy.documentId);
});
