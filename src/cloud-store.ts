import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { cloudClient } from './cloud-auth';
import { applyChartTiming, chartOrigin, timingNanoseconds } from './chart-timing';
import type { ChartTimingSource } from './chart-timing';
import type { Chart } from './chart';
import { parseCloudTiming, timingData } from './cloud-timing';
import type { SavedTiming } from './cloud-timing';
import { cloudChartPath, DEFAULT_DIFFICULTY } from './difficulties';
import type { Difficulty } from './difficulties';

const chartRef = (db: Firestore, collection: 'draftCharts'|'publishedCharts', id: string, difficulty: Difficulty) => {
  const [first,...rest] = cloudChartPath(collection, id, difficulty);
  return doc(db, first, ...rest);
};

const conflict = () => new Error('別の編集が保存されています。管理画面を開き直してください。');
async function session(user: User) {
  const client = await cloudClient();
  if (client.auth.currentUser?.uid !== user.uid) throw new Error('ログイン状態が変わりました。管理画面を開き直してください。');
  return client;
}

async function readTiming(db: Firestore, collection: 'draftCharts'|'publishedCharts', source: ChartTimingSource, difficulty: Difficulty): Promise<SavedTiming | null> {
  const snapshot = await getDocFromServer(chartRef(db, collection, source.documentId, difficulty));
  return snapshot.exists() ? parseCloudTiming(snapshot.data(), source, difficulty) : null;
}

export async function readDraft(source: ChartTimingSource, user: User, difficulty: Difficulty): Promise<SavedTiming | null> {
  const {db} = await session(user);
  return readTiming(db, 'draftCharts', source, difficulty);
}

// Legacy documents contain full charts. Only offer their start position as an editing value.
async function readLegacyOrigin(db: Firestore, collection: 'draftCharts'|'publishedCharts', songId: string, source: ChartTimingSource, difficulty: Difficulty): Promise<number | null> {
  const snapshot = await getDocFromServer(chartRef(db, collection, songId, difficulty));
  const value = snapshot.data();
  if (!value || value.songId !== songId || value.videoId !== source.chart.videoId || typeof value.json !== 'string') return null;
  const levelMatches = difficulty === DEFAULT_DIFFICULTY
    ? value.schemaVersion === 1 && value.difficulty === undefined
    : value.schemaVersion === 2 && value.difficulty === difficulty;
  if (!levelMatches) return null;
  try {
    const chart = JSON.parse(value.json) as Chart;
    if (chart.videoId !== source.chart.videoId) return null;
    const seconds = chartOrigin(chart);
    if (typeof seconds !== 'number') return null;
    const origin = timingNanoseconds(seconds);
    applyChartTiming(source.chart, origin);
    return origin;
  } catch {
    return null;
  }
}

export async function readAdminTiming(songId: string, source: ChartTimingSource, user: User, difficulty: Difficulty) {
  const {db} = await session(user);
  const [draft, published, legacy] = await Promise.all([
    readTiming(db, 'draftCharts', source, difficulty),
    readTiming(db, 'publishedCharts', source, difficulty),
    Promise.allSettled([
      readLegacyOrigin(db, 'draftCharts', songId, source, difficulty),
      readLegacyOrigin(db, 'publishedCharts', songId, source, difficulty),
    ]),
  ]);
  const [legacyDraft, legacyPublished] = legacy;
  return { draft, published,
    legacyDraftOrigin: legacyDraft.status === 'fulfilled' ? legacyDraft.value : null,
    legacyPublishedOrigin: legacyPublished.status === 'fulfilled' ? legacyPublished.value : null,
    legacyUnavailable: legacy.some(result => result.status === 'rejected'),
  };
}

export async function saveDraft(source: ChartTimingSource, user: User, originNs: number, expectedRevision: number, difficulty: Difficulty): Promise<SavedTiming> {
  const chart = applyChartTiming(source.chart, originNs);
  const {db} = await session(user);
  const revision = await runTransaction(db, async transaction => {
    const ref = chartRef(db, 'draftCharts', source.documentId, difficulty);
    const previous = await transaction.get(ref);
    const current = previous.exists() ? parseCloudTiming(previous.data(), source, difficulty).revision : 0;
    if (current !== expectedRevision) throw conflict();
    const revision = current + 1;
    transaction.set(ref, {...timingData(source,difficulty,originNs),revision,updatedAt:serverTimestamp(),updatedBy:user.uid});
    return revision;
  });
  return {chart, originNs, revision};
}

export async function publishDraft(source: ChartTimingSource, user: User, saved: SavedTiming, difficulty: Difficulty): Promise<number> {
  const {db} = await session(user);
  const data = timingData(source, difficulty, saved.originNs);
  return runTransaction(db, async transaction => {
    const draftRef = chartRef(db, 'draftCharts', source.documentId, difficulty);
    const publishedRef = chartRef(db, 'publishedCharts', source.documentId, difficulty);
    const draft = await transaction.get(draftRef);
    const previous = await transaction.get(publishedRef);
    if (!draft.exists() || draft.data().revision !== saved.revision || draft.data().json !== data.json) throw conflict();
    const revision = (previous.exists() ? parseCloudTiming(previous.data(), source, difficulty).revision : 0) + 1;
    transaction.set(publishedRef, {...data,revision,draftRevision:saved.revision,updatedAt:serverTimestamp(),updatedBy:user.uid});
    return revision;
  });
}
