import './style.css';
import './admin.css';
import { cloudConfig } from './cloud-config';
import { loginWithGoogle, logout, watchAdminAccess } from './cloud-auth';
import type { AccessState } from './cloud-auth';
import type { User } from 'firebase/auth';
import { publishDraft, readAdminTiming, saveDraft } from './cloud-store';
import type { SavedTiming } from './cloud-timing';
import { applyChartTiming, chartOrigin, chartTimingSource, NANOSECONDS, timingNanoseconds } from './chart-timing';
import type { ChartTimingSource } from './chart-timing';
import { bundledChart } from './bundled-charts';
import { findSong, SONGS } from './songs';
import type { Song } from './songs';
import { DIFFICULTIES, DEFAULT_DIFFICULTY, findDifficulty, difficultyLabel } from './difficulties';
import type { Difficulty } from './difficulties';
import { playableNotes } from './note-display';
import type { Chart } from './chart';
import type { mountAdminChartPreview } from './admin-chart-preview';

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id)! as T;
const initialApp = el('app').outerHTML, login = el<HTMLButtonElement>('google-login');
const toolbar = el('admin-tools'), status = el('cloud-status');
const save = el<HTMLButtonElement>('cloud-save'), publish = el<HTMLButtonElement>('cloud-publish');
const songSelect = el<HTMLSelectElement>('admin-song'), difficultySelect = el<HTMLSelectElement>('admin-difficulty');
for (const {id,label} of DIFFICULTIES) difficultySelect.add(new Option(label,id));
for (const item of SONGS) songSelect.add(new Option(item.title,item.id));

const params = new URLSearchParams(location.search);
let song = findSong(params.get('song')) ?? SONGS[0];
let difficulty = findDifficulty(params.get('difficulty')) ?? DEFAULT_DIFFICULTY;
let user: User | null = null, source: ChartTimingSource | null = null, saved: SavedTiming | null = null;
let preview: ReturnType<typeof mountAdminChartPreview> | null = null;
let originNs = 0, loadedOriginNs = 0, dirty = false, busy = false, allowed = false, generation = 0;
const listeners = new AbortController(), signal = listeners.signal;
const initialTiming = () => timingNanoseconds(chartOrigin(source!.chart));
const formatTime = (seconds: number) => seconds.toLocaleString('en',{minimumFractionDigits:3,maximumFractionDigits:9,useGrouping:false});

function controls(): void {
  save.disabled = publish.disabled = busy || !allowed || !source;
  songSelect.disabled = difficultySelect.disabled = busy || !allowed;
  el<HTMLInputElement>('alignment-origin')?.toggleAttribute('disabled', save.disabled);
  el('app').querySelectorAll<HTMLButtonElement>('[data-adjust],#alignment-reset,#legacy-timing-actions button').forEach(button => { button.disabled = save.disabled; });
}
function clearEditor(): void {
  preview?.dispose(); preview = null;
  generation++; source = null; saved = null; dirty = false; toolbar.hidden = true;
  if (!document.getElementById('google-login')) el('app').outerHTML = initialApp;
}
function errorText(error: unknown): string {
  const code = (error as {code?:string})?.code;
  if (code === 'auth/popup-closed-by-user') return 'ログインをキャンセルしました。';
  if (code === 'auth/popup-blocked') return 'ログイン画面を開けませんでした。ポップアップを許可して、もう一度押してください。';
  if (code === 'auth/unauthorized-domain') return 'このサイトのログイン用ドメインが未登録です。管理者が接続設定を確認してください。';
  if (code === 'auth/operation-not-allowed') return 'Googleログインがまだ有効になっていません。管理者が接続設定を確認してください。';
  if (code === 'auth/internal-error') return 'ログイン画面に接続できませんでした。接続やブラウザの制限を確認して、もう一度お試しください。';
  if (code === 'permission-denied' || code === 'auth/user-disabled') return '保存する権限を確認できません。管理者としてログインし直してください。';
  if (code === 'unavailable' || code === 'auth/network-request-failed') return '接続できませんでした。変更は未保存です。接続を確認して再試行してください。';
  if (code) return '操作を完了できませんでした。ログインや保存先の設定を確認して再試行してください。';
  return error instanceof Error ? error.message : '操作を完了できませんでした。';
}
function displayTiming(chart: Chart): void {
  el<HTMLInputElement>('alignment-origin').value = formatTime(originNs/NANOSECONDS);
  el('timing-position-info').textContent = `収録MIDIの開始位置 ${formatTime(chartOrigin(source!.chart))}秒 · 最初のノーツ ${formatTime(chart.startTime)}秒`;
}
function displayPublishedTiming(value: number | null): void {
  const info = el('published-timing-info');
  info.hidden = value === null;
  info.textContent = value === null ? '' : `現在の公開位置 ${formatTime(value/NANOSECONDS)}秒`;
}
function displayLegacyTiming(draft: number | null, published: number | null, unavailable: boolean): void {
  const actions = el('legacy-timing-actions');
  const previous = [
    {label:'以前の公開位置', value:published},
    {label:'以前の下書き位置', value:draft === published ? null : draft},
  ];
  for (const {label, value} of previous) {
    if (value === null) continue;
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'text-button';
    button.textContent = `${label}（${formatTime(value/NANOSECONDS)}秒）を使う`;
    button.addEventListener('click',()=>changeTiming(value));
    actions.append(button);
  }
  const hasValues = actions.childElementCount > 0;
  el('legacy-timing').hidden = !hasValues && !unavailable;
  el('legacy-timing-info').hidden = actions.hidden = !hasValues;
  el('legacy-timing-unavailable').hidden = !unavailable;
}
function changeTiming(value: number): void {
  if (busy || !source) return;
  try {
    const chart = applyChartTiming(source.chart,value);
    originNs = value;
    preview?.setChart(chart);
    displayTiming(chart);
    dirty = originNs !== loadedOriginNs;
    status.textContent = dirty ? '開始位置に未保存の変更があります。' : '開始位置を確認できます。';
  } catch (error) {
    status.textContent = errorText(error);
    el<HTMLInputElement>('alignment-origin').value = formatTime(originNs/NANOSECONDS);
  }
}
async function perform(action: () => Promise<void>): Promise<void> {
  if (busy || !allowed || !user || !source) return;
  const current = generation; busy = true; controls();
  try { await action(); } catch (error) { if (current === generation) status.textContent = errorText(error); }
  finally { busy = false; controls(); }
}
async function persist(): Promise<SavedTiming> {
  const actor = user!, current = generation;
  const result = await saveDraft(source!, actor, originNs, saved?.revision ?? 0, difficulty);
  if (current !== generation || user?.uid !== actor.uid || !allowed) throw new Error('ログイン状態が変わりました。');
  saved = result; loadedOriginNs = result.originNs; dirty = false;
  status.textContent = `下書きを保存しました（版 ${result.revision}）。`;
  return result;
}
async function openEditor(next: Song, requested: Difficulty = difficulty): Promise<void> {
  const actor = user!; clearEditor(); const current = generation; song = next;
  status.textContent = '収録MIDIと開始位置の下書きを読み込んでいます…';
  const levels = new Map(DIFFICULTIES.map(({id})=>[id,bundledChart(song,id)]));
  for (const option of difficultySelect.options) option.disabled = !levels.get(option.value as Difficulty);
  const level = levels.get(requested) ? requested : DIFFICULTIES.find(({id})=>levels.get(id))?.id ?? DEFAULT_DIFFICULTY;
  difficulty = level;
  songSelect.value = next.id; difficultySelect.value = level; toolbar.hidden = false; controls();
  const chart = levels.get(level);
  if (!chart) {
    status.textContent = 'この曲の収録MIDI譜面は準備中です。'; return;
  }
  const active = () => current === generation && allowed && user?.uid === actor.uid;
  let midi: ChartTimingSource, timing: Awaited<ReturnType<typeof readAdminTiming>>, template: string;
  let mountPreview: typeof mountAdminChartPreview;
  try {
    const [loaded, view, player] = await Promise.all([chartTimingSource(next.id, chart),import('./admin-timing-template.html?raw'),import('./admin-chart-preview')]);
    if (!active()) return;
    midi = loaded; template = view.default;
    mountPreview = player.mountAdminChartPreview;
    timing = await readAdminTiming(next.id, midi, actor, level);
  } catch (error) { if (active()) status.textContent = errorText(error); return; }
  if (!active()) return;
  const parsed = new DOMParser().parseFromString(template,'text/html');
  el('app').replaceWith(document.importNode(parsed.getElementById('app')!,true));
  const {draft, published, legacyDraftOrigin, legacyPublishedOrigin, legacyUnavailable} = timing;
  const loaded = draft ?? published;
  source = midi; saved = draft; originNs = loadedOriginNs = loaded?.originNs ?? initialTiming();
  el('timing-song-title').textContent = song.title;
  el('note-count').textContent = `${playableNotes(chart.notes).length} NOTES`;
  const originInput = el<HTMLInputElement>('alignment-origin');
  originInput.addEventListener('change',()=>changeTiming(timingNanoseconds(originInput.valueAsNumber)));
  el('app').querySelectorAll<HTMLButtonElement>('button[data-adjust]').forEach(button => {
    button.addEventListener('click',()=>changeTiming(originNs + Number(button.dataset.adjust)*1_000_000));
  });
  el('alignment-reset').addEventListener('click',()=>changeTiming(initialTiming()));
  const adjusted = loaded?.chart ?? chart;
  preview = mountPreview(el('app'),next,adjusted);
  displayTiming(adjusted);
  displayPublishedTiming(published?.originNs ?? null);
  displayLegacyTiming(legacyDraftOrigin,legacyPublishedOrigin,legacyUnavailable);
  if (draft) status.textContent = `下書きの版 ${draft.revision} を読み込みました。`;
  else if (published) status.textContent = `公開版 ${published.revision} の開始位置を読み込みました。`;
  else status.textContent = '収録MIDIの開始位置を読み込みました。';
  const url = new URL(location.href); url.searchParams.set('song',song.id); url.searchParams.set('difficulty',difficulty); history.replaceState(null,'',url);
  controls();
}
async function access(state: AccessState): Promise<void> {
  if (state.phase === 'checking' && source && user?.uid === state.user?.uid) {
    preview?.setActive(false);
    allowed = false; controls(); status.textContent = '管理者権限を確認しています…'; return;
  }
  const same = user?.uid === state.user?.uid;
  user = state.user; allowed = state.phase === 'allowed';
  el('admin-session').hidden = !user;
  el('admin-account').textContent = user?.email ?? '';
  if (allowed && user) {
    if (source && same) { preview?.setActive(true); controls(); return; }
    try { await openEditor(song); } catch (error) { status.textContent = errorText(error); }
    return;
  }
  clearEditor(); controls();
  const button = el<HTMLButtonElement>('google-login'); button.disabled = state.phase === 'checking';
  const labels = {out:'Googleでログインしてください。',checking:'管理者権限を確認しています…',denied:'このアカウントには編集権限がありません。登録済みの管理者アカウントを選んでください。',error:'ログイン状態を確認できませんでした。接続を確認してページを開き直してください。',allowed:''};
  el('login-status').textContent = labels[state.phase];
  el('admin-account-id').hidden = !user || state.phase !== 'denied';
  el('admin-account-id').textContent = user ? `アカウントID：${user.uid}` : '';
}
document.addEventListener('click', event => {
  if (!(event.target as Element).closest('#google-login')) return;
  const button = el<HTMLButtonElement>('google-login'); button.disabled = true;
  void loginWithGoogle().catch(error => { el('login-status').textContent = errorText(error); }).finally(() => { if (document.getElementById('google-login')) el<HTMLButtonElement>('google-login').disabled = false; });
}, {signal});
el('admin-logout').addEventListener('click', () => {
  if (dirty && !confirm('未保存の変更があります。ログアウトしますか？')) return;
  void logout().then(() => location.replace('./admin.html')).catch(error => { status.textContent = errorText(error); });
}, {signal});
save.addEventListener('click', () => void perform(async () => { await persist(); }), {signal});
publish.addEventListener('click', () => void perform(async () => {
  const destination = import.meta.env.MODE === 'pages' ? '本番と同じFirebase・収録譜面の版を使う場合、本番にも反映されます。' : '';
  if (!confirm(`「${song.title} / ${difficultyLabel(difficulty)}」の開始位置 ${formatTime(originNs/NANOSECONDS)}秒を公開します。${destination}`)) return;
  const current = generation, actor = user!;
  const snapshot = dirty || !saved ? await persist() : saved;
  const revision = await publishDraft(source!,actor,snapshot,difficulty);
  if (current === generation) {
    displayPublishedTiming(snapshot.originNs);
    status.textContent = `公開しました（公開版 ${revision}）。`;
  }
}), {signal});
function switchChart(next: Song, level: Difficulty): void {
  if (dirty && !confirm('未保存の変更があります。保存せずに譜面を切り替えますか？')) {
    songSelect.value = song.id; difficultySelect.value = difficulty; return;
  }
  void openEditor(next,level).catch(error=>{status.textContent = errorText(error);});
}
songSelect.addEventListener('change',()=>switchChart(findSong(songSelect.value)!,difficulty),{signal});
difficultySelect.addEventListener('change',()=>switchChart(song,findDifficulty(difficultySelect.value)!),{signal});
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } }, {signal});
window.addEventListener('pagehide',()=>preview?.setActive(false),{signal});
window.addEventListener('pageshow',()=>{if (allowed) preview?.setActive(true);},{signal});
let stopAccess = () => {};
if (!cloudConfig) { login.disabled = true; el('login-status').textContent = '管理者ログインは準備中です。設定が完了するとGoogleでログインできます。'; }
else stopAccess = watchAdminAccess(state=>void access(state));
if (import.meta.hot) import.meta.hot.dispose(()=>{stopAccess();clearEditor();listeners.abort();});
