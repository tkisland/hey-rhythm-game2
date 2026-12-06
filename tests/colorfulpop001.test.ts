import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import config from '../charts/source/game-colorfulpop.config.json';
import { bundledChart } from '../src/bundled-charts';
import chart from '../src/charts/colorfulpop001.json';
import { convertMidi } from '../src/midi';
import { dailySong } from '../src/song-spotlight';
import { COLORFUL_POP_RESISTANCE, SONGS } from '../src/songs';
import { autoplayChart } from './chart-autoplay';

it('reproduces the zero-offset chart and completes all 577 notes', () => {
  const input = readFileSync(new URL('../charts/source/game-colorfulpop.mid', import.meta.url));
  const converted = convertMidi(input, config);
  expect(converted).toEqual(chart);
  expect(bundledChart(COLORFUL_POP_RESISTANCE)).toEqual(chart);
  expect(converted).toMatchObject({ videoId: '6-DZ0J0YqE8', bpm: 156.000156, beatOrigin: 0, startTime: 0 });
  expect(converted.notes[0]).toMatchObject({ time: 0, lane: 0, type: 'hold', endTime: 1.3461525 });
  expect(converted.notes.filter(note => note.gimmick === 'dd').map(note => note.time))
    .toEqual([70.76916, 70.9614675, 71.153775, 71.3460825]);
  const game = autoplayChart(converted);
  expect(game.finished).toBe(true);
  expect(game.counts).toEqual({ PERFECT: 577, GREAT: 0, GOOD: 0, MISS: 0 });
});

it('includes カラフルポップレジスタンス in the next daily rotation', () => {
  const at = (day: string) => dailySong(SONGS, Date.parse(`${day}T00:00:00+09:00`))?.id;
  expect(at('2026-12-11')).toBe('colorful-pop-resistance');
});
