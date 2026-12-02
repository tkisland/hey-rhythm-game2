import type { Chart } from './chart';
import { MAX_TIME } from './chart-data';
import { chartHash } from './ranking-api';

export const NANOSECONDS = 1_000_000_000;
export const timingNanoseconds = (seconds: number): number => Math.round(seconds * NANOSECONDS);
export const chartOrigin = (chart: Chart): number => chart.midiOrigin ?? chart.beatOrigin ?? chart.startTime;

export interface ChartTimingSource {
  chart: Chart;
  json: string;
  documentId: string;
}

export async function chartTimingSource(songId: string, chart: Chart): Promise<ChartTimingSource> {
  const json = JSON.stringify(chart);
  return {chart, json, documentId:`timing-v1-${songId}-${await chartHash(json)}`};
}

/** Use integer nanoseconds so this shift matches the PHP scorer. */
export function applyChartTiming(chart: Chart, originNs: number): Chart {
  const maximum = MAX_TIME * NANOSECONDS;
  if (!Number.isSafeInteger(originNs) || originNs < 0 || originNs > maximum) throw new Error('譜面開始位置は0〜7200秒で指定してください。');
  const delta = originNs - timingNanoseconds(chartOrigin(chart));
  if (delta === 0) return chart;
  const shift = (time: number): number => {
    const moved = timingNanoseconds(time) + delta;
    if (moved < 0 || moved > maximum) throw new Error('譜面全体が0〜7200秒に収まる開始位置にしてください。');
    return moved / NANOSECONDS;
  };
  return {
    ...chart,
    startTime: shift(chart.startTime),
    beatOrigin: shift(chart.beatOrigin ?? chart.startTime),
    midiOrigin: originNs / NANOSECONDS,
    ...(chart.tempoChanges && {tempoChanges: chart.tempoChanges.map(change => ({...change,time:shift(change.time)}))}),
    notes: chart.notes.map(note => ({
      ...note,
      time: shift(note.time),
      ...(note.sourceTime !== undefined && {sourceTime:shift(note.sourceTime)}),
      ...(note.type === 'hold' && {endTime:shift(note.endTime)}),
      ...(note.type === 'hold' && note.sourceEndTime !== undefined && {sourceEndTime:shift(note.sourceEndTime)}),
      ...(note.path && {path:note.path.map(point => ({...point,time:shift(point.time)}))}),
    })),
  };
}

// Keep the unadjusted board's existing hash. Adjusted boards depend on the MIDI-backed chart and its start position.
export function timedChartRankingKey(source: ChartTimingSource, originNs: number): string {
  return originNs === timingNanoseconds(chartOrigin(source.chart)) ? source.json : `${source.json}\nstart-origin-ns:${originNs}`;
}
