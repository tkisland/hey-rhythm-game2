import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { cloudClient } from './cloud-auth';
import { applyChartTiming } from './chart-timing';
import type { ChartTimingSource } from './chart-timing';
import { parseCloudTiming, timingData } from './cloud-timing';
import type { SavedTiming } from './cloud-timing';
import { cloudChartPath } from './difficulties';
import type { Difficulty } from './difficulties';

const timingRef = (db: Firestore, collection: 'draftCharts'|'publishedCharts', source: ChartTimingSource, difficulty: Difficulty) => {
  const [first,...rest] = cloudChartPath(collection, source.documentId, difficulty);
  return doc(db, first, ...rest);
};

const conflict = () => new Error('別の編集が保存されています。管理画面を開き直してください。');
async function session(user: User) {
  const client = await cloudClient();
  if (client.auth.currentUser?.uid !== user.uid) throw new Error('ログイン状態が変わりました。管理画面を開き直してください。');
  return client;
}

export async function readDraft(source: ChartTimingSource, user: User, difficulty: Difficulty): Promise<SavedTiming | null> {
  const {db} = await session(user);
  const snapshot = await getDocFromServer(timingRef(db, 'draftCharts', source, difficulty));
  return snapshot.exists() ? parseCloudTiming(snapshot.data(), source, difficulty) : null;
}

export async function saveDraft(source: ChartTimingSource, user: User, originNs: number, expectedRevision: number, difficulty: Difficulty): Promise<SavedTiming> {
  const chart = applyChartTiming(source.chart, originNs);
  const {db} = await session(user);
  const revision = await runTransaction(db, async transaction => {
    const ref = timingRef(db, 'draftCharts', source, difficulty);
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
    const draftRef = timingRef(db, 'draftCharts', source, difficulty);
    const publishedRef = timingRef(db, 'publishedCharts', source, difficulty);
    const draft = await transaction.get(draftRef);
    const previous = await transaction.get(publishedRef);
    if (!draft.exists() || draft.data().revision !== saved.revision || draft.data().json !== data.json) throw conflict();
    const revision = (previous.exists() ? parseCloudTiming(previous.data(), source, difficulty).revision : 0) + 1;
    transaction.set(publishedRef, {...data,revision,draftRevision:saved.revision,updatedAt:serverTimestamp(),updatedBy:user.uid});
    return revision;
  });
}
