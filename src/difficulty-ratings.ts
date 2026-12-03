import {bundledChart} from './bundled-charts';
import {chartTimingSource,timedChartRankingKey} from './chart-timing';
import {publishedTiming} from './cloud-published';
import {findDifficulty} from './difficulties';
import type {Difficulty} from './difficulties';
import {chartHash} from './ranking-api';
import {findSong,isPublicDifficulty} from './songs';
import type {Song} from './songs';

export function ratingText(starsX2:number): string {
  return `実測難度 ★ ${(starsX2/2).toFixed(1)}`;
}

export async function activeChartHash(song:Song,difficulty:Difficulty): Promise<string|null> {
  if(!isPublicDifficulty(song,difficulty))return null;
  const chart=bundledChart(song,difficulty);
  if(!chart)return null;
  const source=await chartTimingSource(song.id,chart);
  const timing=await publishedTiming(source,difficulty);
  return chartHash(timing?timedChartRankingKey(source,timing.originNs):source.json);
}

export async function loadDifficultyRatings(signal:AbortSignal): Promise<Map<string,number>> {
  const ratings=new Map<string,number>();
  if(import.meta.env.MODE==='pages')return ratings;
  const response=await fetch(new URL('./api/difficulty.php',location.href),{
    cache:'no-store',credentials:'omit',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)]),
  });
  if(!response.ok)return ratings;
  const body=await response.json();
  if(body.ok!==true || !Array.isArray(body.ratings))return ratings;
  const candidates=new Map<string,{songId:string;difficulty:string;versions:Map<string,number>}>();
  for(const row of body.ratings){
    if(!row || typeof row.songId!=='string' || typeof row.difficulty!=='string'
      || typeof row.chartHash!=='string' || !/^[a-f0-9]{64}$/.test(row.chartHash)
      || !Number.isInteger(row.starsX2) || row.starsX2<2 || row.starsX2>10)continue;
    const key=`${row.songId}/${row.difficulty}`;
    const group=candidates.get(key) ?? {songId:row.songId,difficulty:row.difficulty,versions:new Map()};
    group.versions.set(row.chartHash,row.starsX2);
    candidates.set(key,group);
  }
  // Resolve timing only for the songs with a public candidate, using the same
  // MIDI identity as the actual play page (including the start offset).
  await Promise.all([...candidates].map(async ([key,{songId,difficulty,versions}])=>{
    const song=findSong(songId), level=findDifficulty(difficulty);
    if(!song || !level)return;
    const hash=await activeChartHash(song,level);
    const stars=hash===null?undefined:versions.get(hash);
    if(stars!==undefined && !signal.aborted)ratings.set(key,stars);
  }));
  return ratings;
}
