import { cloudConfig, cloudEmulators } from './cloud-config';
import { parseCloudTiming } from './cloud-timing';
import type { SavedTiming } from './cloud-timing';
import type { ChartTimingSource } from './chart-timing';
import { cloudChartPath } from './difficulties';
import type { Difficulty } from './difficulties';

/** Read the timing document for this exact MIDI-backed version, without initializing Auth. */
export async function publishedTiming(source: ChartTimingSource, difficulty: Difficulty): Promise<SavedTiming | null> {
  if (!cloudConfig) return null;
  const origin = cloudEmulators ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com';
  const path = cloudChartPath('publishedCharts',source.documentId,difficulty).map(encodeURIComponent).join('/');
  const url = `${origin}/v1/projects/${encodeURIComponent(cloudConfig.projectId)}/databases/(default)/documents/${path}?key=${encodeURIComponent(cloudConfig.apiKey)}`;
  try {
    const response = await fetch(url, {cache:'no-store', signal:AbortSignal.timeout(8000)});
    if (!response.ok) return null;
    const document = await response.json() as {fields?: Record<string,{stringValue?:string;integerValue?:string}>};
    const value = Object.fromEntries(Object.entries(document.fields ?? {}).map(([key,field]) => [
      key, field.integerValue !== undefined ? Number(field.integerValue) : field.stringValue,
    ]));
    return parseCloudTiming(value, source, difficulty);
  } catch {
    // An unavailable or invalid timing document cannot prevent use of the shipped MIDI chart.
    return null;
  }
}
