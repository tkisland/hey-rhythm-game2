export interface SongUnlocks {
  songIds: string[];
  dailySongIds: string[];
  newSongIds: string[];
  remainingPlays: number | null;
  nextReleaseAt: number | null;
}

const seenSongsKey='hey-rhythm-seen-unlocked-songs-v1';
const validIds=(value:unknown):value is string[]=>Array.isArray(value) && value.every(id=>typeof id==='string');

export function detectNewSongUnlocks(state:SongUnlocks,previous:SongUnlocks|null): string[] {
  let stored:string[]|null=null;
  try{
    const value:unknown=JSON.parse(localStorage.getItem(seenSongsKey) ?? 'null');
    if(validIds(value))stored=value;
  }catch{/* The current page can track releases when storage is unavailable. */}

  const known=new Set([...(stored ?? []),...(previous?.songIds ?? [])]);
  const newlyUnlocked=stored || previous
    ? state.newSongIds.filter(id=>!known.has(id) && state.songIds.includes(id))
    : [];
  const observed=new Set([...known,...state.songIds]);
  if(observed.size!==stored?.length){
    try{localStorage.setItem(seenSongsKey,JSON.stringify([...observed]));}
    catch{/* The list and the announcement still work in this page. */}
  }
  return newlyUnlocked;
}

export async function loadSongUnlocks(signal?: AbortSignal): Promise<SongUnlocks> {
  const timeout = AbortSignal.timeout(8000);
  const response = await fetch(new URL('./api/song-unlocks.php',location.href),{
    credentials:'omit',cache:'no-store',signal:signal ? AbortSignal.any([signal,timeout]) : timeout,
  });
  if(!response.ok)throw new Error('解禁状況を取得できません。');
  const data=await response.json();
  const validNumber=(value:unknown)=>value===null || typeof value==='number' && Number.isSafeInteger(value) && value>0;
  if(data?.ok!==true || data.enabled!==true || !validIds(data.songIds) || !validIds(data.dailySongIds)
    || !validNumber(data.remainingPlays) || !validNumber(data.nextReleaseAt)){
    throw new Error('解禁状況を取得できません。');
  }
  const {songIds,dailySongIds,remainingPlays,nextReleaseAt}=data;
  const newSongIds=validIds(data.newSongIds)?data.newSongIds:[];
  return {songIds,dailySongIds,newSongIds,remainingPlays,nextReleaseAt};
}
