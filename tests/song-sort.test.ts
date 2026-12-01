import {afterEach,expect,it,vi} from 'vitest';
import {SONGS} from '../src/songs';
import {loadSongSort,saveSongSort,sortSongs,SONG_SORT_KEY} from '../src/song-sort';
const titles=(mode:Parameters<typeof sortSongs>[1])=>sortSongs(SONGS,mode).map(s=>s.title);
afterEach(()=>vi.unstubAllGlobals());
it('orders the catalog by the supplied Japanese readings without changing catalog order',()=>{
 const before=[...SONGS];
 expect(titles('title')).toEqual(['カラフルポップレジスタンス','SUPER MOMMY GIRLS','Happy Go Round','ビスケットケース','PLAYFUL ROMANTIC','BABY BABY BABY','Hey!Yummy!','POJI POJI GO','MAGNET','夜空ウィズユー','LOOK!!']);
 expect(SONGS).toEqual(before);
});
it('orders all songs by their official first release dates',()=>{
 const releases=[
  ['LOOK!!','2022-01-28'],
  ['MAGNET','2022-02-25'],
  ['ビスケットケース','2022-07-08'],
  ['SUPER MOMMY GIRLS','2024-09-01'],
  ['Hey!Yummy!','2025-07-07'],
  ['POJI POJI GO','2025-07-29'],
  ['PLAYFUL ROMANTIC','2025-12-12'],
  ['夜空ウィズユー','2026-05-20'],
  ['BABY BABY BABY','2026-06-02'],
  ['カラフルポップレジスタンス','2026-07-02'],
  ['Happy Go Round','2026-09-01'],
 ];
 expect(sortSongs(SONGS,'release-asc').map(song=>[song.title,song.releaseDate])).toEqual(releases);
 expect(titles('release-desc')).toEqual(releases.map(([title])=>title).reverse());
});
it('keeps unknown dates last in either direction and breaks ties by reading then stable ID',()=>{
 const base=SONGS[0];
 const songs=[{...base,id:'z',reading:undefined,title:'あ',releaseDate:undefined},{...base,id:'b',reading:'い',releaseDate:'2024-01-01'},{...base,id:'a',reading:'い',releaseDate:'2024-01-01'}];
 for(const mode of ['release-asc','release-desc'] as const)expect(sortSongs(songs,mode).map(s=>s.id)).toEqual(['a','b','z']);
 expect(sortSongs(songs,'title').map(s=>s.id)).toEqual(['z','a','b']);
});
it('restores valid preferences and defaults safely when storage is absent, corrupt or blocked',()=>{
 const data=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)});
 expect(loadSongSort()).toBe('title');saveSongSort('release-asc');expect(data.get(SONG_SORT_KEY)).toBe('release-asc');expect(loadSongSort()).toBe('release-asc');
 data.set(SONG_SORT_KEY,'popular');expect(loadSongSort()).toBe('title');
 vi.stubGlobal('localStorage',{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}});
 expect(loadSongSort()).toBe('title');expect(()=>saveSongSort('release-desc')).not.toThrow();
});
