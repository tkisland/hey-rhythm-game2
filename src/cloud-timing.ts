import { applyChartTiming } from './chart-timing';
import type { ChartTimingSource } from './chart-timing';
import type { Chart } from './chart';
import { DEFAULT_DIFFICULTY } from './difficulties';
import type { Difficulty } from './difficulties';

export interface SavedTiming { originNs: number; revision: number; chart: Chart }

export function timingData(source: ChartTimingSource, difficulty: Difficulty, originNs: number) {
  // Use the existing Firestore document fields under a versioned MIDI-specific document ID.
  return {
    ...(difficulty === DEFAULT_DIFFICULTY ? {schemaVersion:1} : {schemaVersion:2,difficulty}),
    songId: source.documentId,
    videoId: source.chart.videoId,
    noteCount: source.chart.notes.length,
    json: JSON.stringify({originNs}),
  };
}

export function parseCloudTiming(value: Record<string, unknown>, source: ChartTimingSource, difficulty: Difficulty): SavedTiming {
  const levelMatches = difficulty === DEFAULT_DIFFICULTY
    ? value.schemaVersion === 1 && value.difficulty === undefined
    : value.schemaVersion === 2 && value.difficulty === difficulty;
  const {json, revision} = value;
  if (!levelMatches || value.songId !== source.documentId || value.videoId !== source.chart.videoId
    || value.noteCount !== source.chart.notes.length || typeof json !== 'string' || json.length > 64
    || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) {
    throw new Error('保存された開始位置を確認できません。');
  }
  const {originNs} = JSON.parse(json) as {originNs: number};
  return {originNs, revision, chart:applyChartTiming(source.chart, originNs)};
}
