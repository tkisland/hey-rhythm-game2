import type {Difficulty} from './difficulties';
import type {Judgement} from './engine';
import {SCORE_RULES_VERSION} from './engine';
export interface RankingBoard {songId:string;difficulty:Difficulty;chartHash:string;rulesVersion:number}
export function rankingBoard(songId:string,difficulty:Difficulty,hash:string):RankingBoard {return {songId,difficulty,chartHash:hash,rulesVersion:SCORE_RULES_VERSION};}
export interface RankingEntry {id:string;name:string;score:number;maxCombo:number;createdAt:number}
export interface RankingResult {score:number;maxCombo:number;results:{id:number;judgement:Judgement}[]}
export class RankingError extends Error {constructor(public code:string,message:string,public retryAfterSeconds?:number){super(message);}}
const endpoint = () => new URL('./api/ranking.php',location.href);
async function request(action:string,data:Record<string,unknown>={},post=false):Promise<any> {
  if(import.meta.env.MODE==='pages')throw new RankingError('static_preview','テスト環境ではランキング登録・結果画像の共有は利用できません。');
  const url=endpoint();url.searchParams.set('action',action);
  if(!post)for(const [key,value] of Object.entries(data))url.searchParams.set(key,String(value));
  let response:Response,body:any;
  try {
    response=await fetch(url,{method:post?'POST':'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000),
      ...(post?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});
    body=await response.json();
  }catch{throw new RankingError('connection','ランキングに接続できません。通信を確認して、もう一度お試しください。');}
  if(!response.ok || body.ok!==true){
    const retryAfter=body.retryAfterSeconds;
    throw new RankingError(typeof body.code==='string'?body.code:'unavailable',typeof body.message==='string'?body.message:'ランキングを利用できません。',
      Number.isSafeInteger(retryAfter) && retryAfter>0 ? retryAfter : undefined);
  }
  return body;
}

function waitToRetry(seconds:number,signal:AbortSignal):Promise<void> {
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(signal.reason);return;}
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},seconds*1000);
    signal.addEventListener('abort',abort,{once:true});
  });
}

async function sendCompletedPlay(action:'submit'|'statistics'|'share',data:Record<string,unknown>,signal:AbortSignal):Promise<any> {
  // An unusually late session can take much longer than a normal request.
  // Give the result screen back to the player after a short, bounded wait.
  let waitBudget=8;
  for(let attempt=0;;attempt++){
    if(signal.aborted)throw signal.reason;
    try{return await request(action,data,true);}
    catch(error){
      if(!(error instanceof RankingError) || error.code!=='too_early' || error.retryAfterSeconds===undefined ||
        attempt>=2 || error.retryAfterSeconds>waitBudget)throw error;
      waitBudget-=error.retryAfterSeconds;
      await waitToRetry(error.retryAfterSeconds,signal);
    }
  }
}
export async function chartHash(json:string):Promise<string> {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(json));
  return [...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
}
export async function rankingStatus():Promise<{enabled:boolean;statisticsEnabled:boolean}> {
  if(import.meta.env.MODE==='pages')return {enabled:false,statisticsEnabled:false};
  const status=await request('status');
  return {enabled:status.enabled===true,statisticsEnabled:status.statisticsEnabled===true};
}
export async function rankingEnabled():Promise<boolean> {return (await rankingStatus()).enabled;}
export async function startRanking(board:RankingBoard):Promise<string> {return (await request('start',{...board},true)).token;}
export async function loadRanking(board:RankingBoard):Promise<RankingEntry[]> {return (await request('leaderboard',{...board})).entries;}
export async function submitRanking(token:string,name:string,result:RankingResult,signal:AbortSignal):Promise<{entry:RankingEntry;rank:number}> {
  return sendCompletedPlay('submit',{token,name,...result},signal);
}
export async function submitPlayStatistics(token:string,result:RankingResult,anonymousId:string|null,signal:AbortSignal):Promise<void> {
  await sendCompletedPlay('statistics',{token,...result,anonymousId},signal);
}
export async function createSharedResult(token:string,result:RankingResult,signal:AbortSignal):Promise<string> {
  const response=await sendCompletedPlay('share',{token,...result},signal);
  if(typeof response.id!=='string'||!/^[a-f0-9]{32}$/.test(response.id))throw new RankingError('invalid_share','共有リンクを確認できません。');
  return response.id;
}
export function normalizeRankingName(value:string):string|null {return /^[a-zA-Z0-9]{3,6}$/.test(value)?value.toUpperCase():null;}
export function renderRanking(list:HTMLOListElement,entries:RankingEntry[],highlight?:string):void {
  list.replaceChildren();
  const format=new Intl.NumberFormat('ja-JP');
  for(const [index,entry] of entries.entries()){
    const row=document.createElement('li');if(entry.id===highlight)row.classList.add('ranking-own');
    const name=document.createElement('strong');name.textContent=`${index+1}. ${entry.name}`;
    const score=document.createElement('span');score.textContent=`${format.format(entry.score)} / COMBO ${format.format(entry.maxCombo)}`;
    row.append(name,score);list.append(row);
  }
}
