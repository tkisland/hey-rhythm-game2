import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import config from '../charts/source/game-magnet.config.json';
import { bundledChart } from '../src/bundled-charts';
import chart from '../src/charts/magnet001.json';
import { convertMidi } from '../src/midi';
import { dailySong } from '../src/song-spotlight';
import { isPublicDifficulty, MAGNET, SONGS } from '../src/songs';
import { autoplayChart } from './chart-autoplay';

it('reproduces the normal chart with four DD notes and completes all 628 notes', () => {
  const source = readFileSync(new URL('../charts/source/game-magnet.mid', import.meta.url));
  expect(() => convertMidi(source, { ...config, pitchAliases: {} })).toThrow('Unmapped MIDI pitch: 72');
  const converted = convertMidi(source, config);
  expect(converted).toEqual(chart);
  expect(bundledChart(MAGNET)).toEqual(chart);
  expect(converted).toMatchObject({ videoId: '1U2GKdo1yMI', bpm: 143.000143, beatOrigin: 4.5, startTime: 4.5 });
  expect(converted.notes[0]).toMatchObject({ time: 4.5, lane: 5, type: 'tap' });
  expect(converted.notes.filter(note => note.gimmick === 'dd').map(note => note.time))
    .toEqual([209.25504, 209.67462, 210.0942, 210.51378]);
  expect((['easy', 'normal', 'hard'] as const).map(difficulty => isPublicDifficulty(MAGNET, difficulty))).toEqual([false, true, false]);
  const game = autoplayChart(converted);
  expect(game.finished).toBe(true);
  expect(game.counts).toEqual({ PERFECT: 628, GREAT: 0, GOOD: 0, MISS: 0 });
});

it('features MAGNET after the other songs in the upcoming daily rotation', () => {
  const at = (day: string) => dailySong(SONGS, Date.parse(`${day}T00:00:00+09:00`))?.id;
  expect(at('2026-12-12')).toBe('magnet');
  expect(at('2026-12-13')).toBe('super-mommy-girls');
});
