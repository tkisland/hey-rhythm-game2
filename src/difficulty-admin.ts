import {activeChartHash} from './difficulty-ratings';
import {findDifficulty} from './difficulties';
import {findSong} from './songs';

interface DifficultyBoard {
  chartHash:string;
  rulesVersion:number;
  currentSource:boolean;
  playCount:number;
  anonymousCount:number;
  unidentifiedCount:number;
  crossSongCount:number;
  distribution:number[];
  medianBaseScore:number;
  reached90:number;
  reached95:number;
  windowStart:number;
  windowEnd:number;
  updatedAt:number;
  aggregationVersion:number;
  ratingMethodVersion:number|null;
  candidateStarsX2:number|null;
  sampleReady:boolean;
  publishable:boolean;
}
interface DifficultyStats {
  ratingsPublic:boolean;
  settings:{collectionEnabled:boolean;windowDays:number;retentionDays:number;minPlays:number;minAnonymous:number};
  boards:DifficultyBoard[];
}
const integer = new Intl.NumberFormat('ja-JP');
const percent = new Intl.NumberFormat('ja-JP',{style:'percent',maximumFractionDigits:2});
const datetime = new Intl.DateTimeFormat('ja-JP',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tokyo'});
const date = (time:number) => datetime.format(time*1000);
const label = (tag:keyof HTMLElementTagNameMap,text:string) => {
  const element=document.createElement(tag);
  element.textContent=text;
  return element;
};

function boardDetails(board:DifficultyBoard,active:string|null,publicOn:boolean): HTMLElement {
  const details = document.createElement('details');
  const current = board.currentSource && board.chartHash===active;
  details.open = current;
  const status = board.candidateStarsX2===null ? '未算出' : `★ ${(board.candidateStarsX2/2).toFixed(1)}`;
  const publication = !current ? '現行譜面と一致しないため対象外'
    : !board.sampleReady ? 'データ不足'
    : !board.publishable ? '候補レート未算出'
    : publicOn ? '公開中' : '公開可能・スイッチOFF';
  details.append(label('summary',`${current?'現行譜面':`譜面 ${board.chartHash.slice(0,12)}`} · ルール ${board.rulesVersion} · ${status}`));
  details.append(
    label('p',`有効 ${integer.format(board.playCount)}プレイ ／ 匿名ID ${integer.format(board.anonymousCount)}件 ／ IDなし ${integer.format(board.unidentifiedCount)}プレイ ／ 複数曲をプレイしたID ${integer.format(board.crossSongCount)}件`),
    label('p',`基本スコア得点率の中央値 ${percent.format(board.medianBaseScore/1_000_000)} ／ 90%到達 ${percent.format(board.reached90/board.playCount)} ／ 95%到達 ${percent.format(board.reached95/board.playCount)}`),
    label('p',`${publication} ／ 集計 v${board.aggregationVersion} ／ 星の算出方式 ${board.ratingMethodVersion===null?'未設定':`v${board.ratingMethodVersion}`}`),
    label('p',`集計期間 ${date(board.windowStart)}〜${date(board.windowEnd)} ／ 最終更新 ${date(board.updatedAt)}（日本時間）`),
  );
  const histogram = document.createElement('ol');
  histogram.className='difficulty-histogram';
  histogram.setAttribute('aria-label','基本スコア得点率の分布');
  board.distribution.forEach((count,index)=>{
    const range=index===10?'100%':`${index*10}%〜${(index+1)*10}%未満`;
    const row=label('li',range);
    const meter=document.createElement('meter');
    meter.max=board.playCount;
    meter.value=count;
    meter.setAttribute('aria-label',range);
    row.append(meter,label('span',`${integer.format(count)}件`));
    histogram.append(row);
  });
  details.append(histogram);
  return details;
}

export function mountDifficultyAdmin(
  request:<T>(data:Record<string,unknown>)=>Promise<T>,
  song:HTMLSelectElement,difficulty:HTMLSelectElement,signal:AbortSignal,
) {
  const switchButton=document.querySelector<HTMLButtonElement>('#difficulty-publication')!;
  const status=document.getElementById('difficulty-status')!;
  const summary=document.getElementById('difficulty-summary')!;
  const rows=document.getElementById('difficulty-boards')!;
  let allowed=false,access=0,read=0,busy=false;
  let data:DifficultyStats|null=null,active:string|null=null;

  function render():void {
    switchButton.disabled=busy || data===null;
    switchButton.setAttribute('aria-checked',String(data?.ratingsPublic===true));
    summary.textContent=data
      ? `公開 ${data.ratingsPublic?'ON':'OFF'} ／ 収集 ${data.settings.collectionEnabled?'ON':'OFF'} ／ 集計 ${data.settings.windowDays}日・原データを最長${data.settings.retentionDays}日保存 ／ 暫定基準 ${data.settings.minPlays}プレイ・${data.settings.minAnonymous}匿名ID`
      : '';
    rows.replaceChildren(...(data?.boards.map(board=>boardDetails(board,active,data!.ratingsPublic)) ?? []));
  }
  async function load():Promise<void> {
    if(!allowed)return;
    const current=++read,songId=song.value,level=difficulty.value;
    data=null;active=null;
    render();
    status.textContent='集計結果を読み込んでいます…';
    try {
      const result=await request<DifficultyStats>({action:'difficulty',songId,difficulty:level});
      if(current!==read)return;
      const item=findSong(songId),selected=findDifficulty(level);
      if(item && selected && result.boards.some(board=>board.currentSource)) {
        const hash=await activeChartHash(item,selected).catch(()=>null);
        if(current!==read)return;
        active=hash;
      }
      data=result;
      render();
      status.textContent=result.boards.length?'':'この曲・難易度の集計結果はまだありません。';
    }catch(error){
      if(current===read)status.textContent=error instanceof Error?error.message:'集計結果を取得できません。';
    }
  }
  switchButton.addEventListener('click',async ()=>{
    if(!data || busy)return;
    const current=access,enabled=!data.ratingsPublic;
    busy=true;
    switchButton.disabled=true;
    status.textContent='公開設定を保存しています…';
    try{
      await request({action:'difficulty-publication',enabled});
      if(current!==access)return;
      await load();
    }catch(error){
      if(current===access)status.textContent=error instanceof Error?error.message:'公開設定を保存できません。';
    }finally{
      if(current===access){busy=false;switchButton.disabled=data===null;}
    }
  },{signal});

  return {
    load,
    setAccess(value:boolean) {
      allowed=value;
      access++;
      read++;
      busy=false;
      data=null;
      active=null;
      status.textContent='';
      render();
    },
  };
}
