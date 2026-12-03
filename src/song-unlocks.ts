export interface SongUnlocks {
  songIds: string[];
  dailySongIds: string[];
  newSongIds: string[];
  remainingPlays: number | null;
  nextReleaseAt: number | null;
}

export async function loadSongUnlocks(signal?: AbortSignal): Promise<SongUnlocks> {
  const timeout = AbortSignal.timeout(8000);
  const response = await fetch(new URL('./api/song-unlocks.php',location.href),{
    credentials:'omit',cache:'no-store',signal:signal ? AbortSignal.any([signal,timeout]) : timeout,
  });
  if(!response.ok)throw new Error('解禁状況を取得できません。');
  const data=await response.json();
  const validIds=(value:unknown):value is string[]=>Array.isArray(value) && value.every(id=>typeof id==='string');
  const validNumber=(value:unknown)=>value===null || typeof value==='number' && Number.isSafeInteger(value) && value>0;
  if(data?.ok!==true || data.enabled!==true || !validIds(data.songIds) || !validIds(data.dailySongIds)
    || !validNumber(data.remainingPlays) || !validNumber(data.nextReleaseAt)){
    throw new Error('解禁状況を取得できません。');
  }
  const {songIds,dailySongIds,remainingPlays,nextReleaseAt}=data;
  const newSongIds=validIds(data.newSongIds)?data.newSongIds:[];
  return {songIds,dailySongIds,newSongIds,remainingPlays,nextReleaseAt};
}
