import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import config from '../charts/source/game-babybabybaby.config.json';
import { bundledChart } from '../src/bundled-charts';
import chart from '../src/charts/baby001.json';
import { convertMidi } from '../src/midi';
import { dailySong } from '../src/song-spotlight';
import { BABY_BABY_BABY, SONGS } from '../src/songs';
import { autoplayChart } from './chart-autoplay';

it('reproduces the supplied chart at video time 1 and completes all 667 notes', () => {
  const input = readFileSync(new URL('../charts/source/game-babybabybaby.mid', import.meta.url));
  const converted = convertMidi(input, config);
  expect(converted).toEqual(chart);
  expect(bundledChart(BABY_BABY_BABY)).toEqual(chart);
  expect(converted).toMatchObject({ videoId: 'wBlGw7de43g', bpm: 200, beatOrigin: 1, startTime: 1 });
  expect(converted.notes[0]).toMatchObject({ time: 1, lane: 0, type: 'tap' });
  const game = autoplayChart(converted);
  expect(game.finished).toBe(true);
  expect(game.counts).toEqual({ PERFECT: 667, GREAT: 0, GOOD: 0, MISS: 0 });
});

it('includes BABY BABY BABY in the next daily rotation', () => {
  const at = (day: string) => dailySong(SONGS, Date.parse(`${day}T00:00:00+09:00`))?.id;
  expect(at('2026-12-10')).toBe('baby-baby-baby');
  expect(at('2026-12-11')).toBe('super-mommy-girls');
});
