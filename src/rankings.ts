import './style.css';
import './menu.css';
import './ranking.css';
import {SONGS,findSong,songUrl} from './songs';
import {findDifficulty,DEFAULT_DIFFICULTY} from './difficulties';
import {bundledChart,publicChartDifficulties} from './bundled-charts';
import {publishedTiming} from './cloud-published';
import {chartTimingSource,timedChartRankingKey} from './chart-timing';
import {rankingEnabled,rankingBoard,chartHash,loadRanking,renderRanking} from './ranking-api';
import {loadSongUnlocks} from './song-unlocks';

const songSelect=document.getElementById('ranking-song') as HTMLSelectElement;
const difficultyFilter=document.getElementById('ranking-difficulty-filter')!;
const difficultySelect=document.getElementById('ranking-difficulty') as HTMLSelectElement;
const status=document.getElementById('ranking-page-status')!,list=document.getElementById('ranking-page-entries') as HTMLOListElement;
const play=document.getElementById('ranking-play') as HTMLAnchorElement;
const params=new URLSearchParams(location.search);
let requestedDifficulty=findDifficulty(params.get('difficulty')) ?? DEFAULT_DIFFICULTY;
let generation=0;
async function show():Promise<void>{
  const song=songSelect.value ? findSong(songSelect.value) : undefined;
  if(!song)return;
  const current=++generation;
  const levels=publicChartDifficulties(song);
  const difficulty=levels.find(({id})=>id===requestedDifficulty)?.id
    ?? levels.find(({id})=>id===DEFAULT_DIFFICULTY)?.id ?? levels[0]?.id;
  difficultySelect.replaceChildren(...levels.map(({id,label})=>new Option(label,id)));
  difficultyFilter.hidden=levels.length<=1;
  status.textContent='ランキングを読み込んでいます…';list.replaceChildren();play.hidden=true;
  if(!difficulty){status.textContent='この曲の譜面は準備中です。';return;}
  requestedDifficulty=difficulty;
  difficultySelect.value=difficulty;
  const url=new URL(location.href);url.searchParams.set('song',song.id);url.searchParams.set('difficulty',difficulty);history.replaceState(null,'',url);
  try {
    const chart=bundledChart(song,difficulty);
    if(!chart){status.textContent='この難易度の譜面は準備中です。';return;}
    play.href=songUrl(song,'game',false,difficulty);play.hidden=false;
    if(!await rankingEnabled()){if(current===generation)status.textContent=import.meta.env.MODE==='pages'?'テスト環境ではランキングを利用できません。本番サイトでご確認ください。':'ランキングは準備中です。';return;}
    const midi=await chartTimingSource(song.id,chart), timing=await publishedTiming(midi,difficulty);
    if(current!==generation)return;
    const entries=await loadRanking(rankingBoard(song.id,difficulty,await chartHash(timing ? timedChartRankingKey(midi,timing.originNs) : midi.json)));
    if(current!==generation)return;
    renderRanking(list,entries);status.textContent=entries.length?'点数 → 最大コンボ → 登録順で表示しています。':'まだ記録がありません。最初の記録を登録しよう！';
  }catch(error){if(current===generation)status.textContent=error instanceof Error?error.message:'ランキングを読み込めませんでした。';}
}
songSelect.addEventListener('change',()=>void show());
difficultySelect.addEventListener('change',()=>{
  requestedDifficulty=findDifficulty(difficultySelect.value) ?? DEFAULT_DIFFICULTY;
  void show();
});
async function loadSongs():Promise<void>{
  const current=++generation;
  const selected=songSelect.value || params.get('song');
  try{
    const ids=__SONG_UNLOCKS__?(await loadSongUnlocks()).songIds:null;
    if(current!==generation)return;
    const songs=ids===null?SONGS:SONGS.filter(song=>ids.includes(song.id));
    songSelect.replaceChildren(...songs.map(song=>new Option(song.title,song.id)));
    const initial=songs.find(song=>song.id===selected) ?? songs[0];
    if(!initial){
      play.hidden=true;difficultyFilter.hidden=true;list.replaceChildren();
      status.textContent='ランキングを表示できる楽曲はまだありません。';
      return;
    }
    songSelect.value=initial.id;
    await show();
  }catch{
    if(current===generation)status.textContent='楽曲の解禁状況を取得できません。';
  }
}
document.getElementById('ranking-refresh')!.addEventListener('click',()=>void loadSongs());
void loadSongs();
