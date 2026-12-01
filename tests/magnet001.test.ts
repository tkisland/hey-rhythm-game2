import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import config from '../charts/source/game-magnet.config.json';
import { bundledChart } from '../src/bundled-charts';
import chart from '../src/charts/magnet001.json';
import { convertMidi } from '../src/midi';
import { dailySong } from '../src/song-spotlight';
import { isPublicDifficulty, MAGNET, SONGS } from '../src/songs';
import { autoplayChart } from './chart-autoplay';

it('reproduces the normal chart and completes all 630 notes', () => {
  const source = readFileSync(new URL('../charts/source/game-magnet.mid', import.meta.url));
  const converted = convertMidi(source, config);
  expect(converted).toEqual(chart);
  expect(bundledChart(MAGNET)).toEqual(chart);
  expect(converted).toMatchObject({ videoId: '1U2GKdo1yMI', bpm: 143.000143, beatOrigin: 4.5, startTime: 4.5 });
  expect(converted.notes[0]).toMatchObject({ time: 4.5, lane: 5, type: 'tap' });
  expect((['easy', 'normal', 'hard'] as const).map(difficulty => isPublicDifficulty(MAGNET, difficulty))).toEqual([false, true, false]);
  const game = autoplayChart(converted);
  expect(game.finished).toBe(true);
  expect(game.counts).toEqual({ PERFECT: 630, GREAT: 0, GOOD: 0, MISS: 0 });
});

it('features MAGNET after the other songs in the upcoming daily rotation', () => {
  const at = (day: string) => dailySong(SONGS, Date.parse(`${day}T00:00:00+09:00`))?.id;
  expect(at('2026-12-12')).toBe('magnet');
  expect(at('2026-12-13')).toBe('super-mommy-girls');
});
