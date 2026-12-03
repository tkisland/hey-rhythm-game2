import type { Chart } from './chart';
import type { Song } from './songs';
import { EditorPreview, previewStart } from './editor-preview';
import { Renderer } from './renderer';
import { loadSettings } from './settings';
import { TapSound } from './sound';
import { PLAYER_STATE, VideoClock } from './sync';
import { createYouTubePlayer } from './youtube';
import type { YouTubePlayer } from './youtube';

export function mountAdminChartPreview(root: HTMLElement, song: Song, initialChart: Chart) {
  const open = root.querySelector<HTMLButtonElement>('#admin-preview-open')!;
  const content = root.querySelector<HTMLElement>('#admin-preview-content')!;
  const first = root.querySelector<HTMLButtonElement>('#admin-preview-first')!;
  const play = root.querySelector<HTMLButtonElement>('#admin-preview-play')!;
  const position = root.querySelector<HTMLOutputElement>('#admin-preview-time')!;
  const status = root.querySelector<HTMLElement>('#admin-preview-status')!;
  const video = root.querySelector<HTMLElement>('.video-frame')!;
  const canvas = root.querySelector<HTMLCanvasElement>('#admin-preview-canvas')!;
  const listeners = new AbortController();
  let chart = initialChart;
  let session: { sync(): void; dispose(): void } | null = null;

  function close(): void {
    session?.dispose();
    session = null;
    video.replaceChildren();
    content.hidden = true;
    open.textContent = 'プレビューを開く';
    open.setAttribute('aria-expanded','false');
  }

  function startSession(): NonNullable<typeof session> {
    const controls = new AbortController(), signal = controls.signal;
    const settings = loadSettings(song), clock = new VideoClock();
    const renderer = new Renderer(canvas), preview = new EditorPreview();
    const sound = new TapSound(() => { status.textContent = 'ノーツ音を再生できません。'; });
    sound.enabled = settings.sound;
    sound.volume = settings.soundVolume;
    sound.tapSound = settings.tapSound;
    let player: YouTubePlayer | null = null;
    let frame = 0, time = 0;
    let seeking: {target:number; deadline:number} | null = null;
    let state: number | null = null;

    function draw(now: number, playing = false): void {
      const events = preview.update(time,playing);
      renderer.pressed = new Set(playing ? preview.notes.filter(note => note.state === 'holding').map(note => note.activeLane ?? note.lane) : []);
      for (const event of events) {
        if (event.boxComplete && event.boxId !== undefined) renderer.completeBox(now,event.boxId);
        else renderer.flash(event.lane,now);
        sound.play(event.lane);
      }
      renderer.draw(preview.notes,time,settings.travel,now,{chart,playing});
      const label = `${time.toFixed(2)} 秒`;
      if (position.value !== label) position.value = label;
    }
    function sync(): void {
      preview.sync(chart);
      preview.seek(time);
      sound.cancelPending();
      renderer.clearEffects();
      draw(performance.now());
    }
    function fail(message: string): void {
      cancelAnimationFrame(frame);
      sound.setPlaybackActive(false);
      sound.cancelPending();
      first.disabled = play.disabled = true;
      status.textContent = message;
    }
    function playbackState(next: number): void {
      if (next === state) return;
      state = next;
      play.textContent = next === PLAYER_STATE.PLAYING ? '一時停止' : '現在位置から再生';
      const label = next === PLAYER_STATE.PLAYING ? 'プレビュー再生中' : next === PLAYER_STATE.BUFFERING ? '動画を読み込み中…'
        : next === PLAYER_STATE.ENDED ? '再生が終了しました。' : '再生待ち';
      status.textContent = label;
    }
    function tick(now: number): void {
      if (!player) return;
      try {
        const raw = player.getCurrentTime(), next = player.getPlayerState();
        playbackState(next);
        const sample = clock.sample(raw,next,now,player.getPlaybackRate());
        if (seeking && Math.abs(sample.rawTime - seeking.target) < 0.25) {
          preview.seek(seeking.target,true);
          seeking = null;
        } else if (seeking && now >= seeking.deadline) {
          seeking = null;
          preview.seek(sample.time);
          status.textContent = '指定位置へ移動できませんでした。もう一度「譜面の最初から再生」を押してください。';
        } else if (sample.seek || sample.resync) {
          preview.seek(sample.time);
          sound.cancelPending();
          renderer.clearEffects();
        }
        time = seeking?.target ?? sample.time;
        const playing = !seeking && sample.playing;
        sound.setPlaybackActive(playing);
        draw(now,playing);
        frame = requestAnimationFrame(tick);
      } catch { fail('動画の再生位置を取得できません。プレビューを開き直してください。'); }
    }
    first.disabled = play.disabled = true;
    play.textContent = '現在位置から再生';
    status.textContent = 'YouTubeプレーヤーを読み込み中…';
    const host = document.createElement('div'); host.id = 'admin-preview-player'; video.replaceChildren(host);
    const disposePlayer = createYouTubePlayer({
      elementId: host.id,
      ready(instance) {
        player = instance;
        first.disabled = play.disabled = false;
        frame = requestAnimationFrame(tick);
      },
      state: playbackState,
      error: fail,
    },song);
    first.addEventListener('click',() => {
      if (!player) return;
      const target = previewStart(undefined,preview.first,settings.travel);
      seeking = {target,deadline:performance.now()+5000};
      clock.reset();
      renderer.clearEffects();
      sound.cancelPending();
      void sound.unlock();
      player.seekTo(target,true);
      player.playVideo();
    },{signal});
    play.addEventListener('click',() => {
      if (!player) return;
      if (player.getPlayerState() === PLAYER_STATE.PLAYING) player.pauseVideo();
      else { void sound.unlock(); player.playVideo(); }
    },{signal});
    sync();
    return {sync,dispose() {
      controls.abort(); cancelAnimationFrame(frame); disposePlayer(); sound.destroy(); renderer.destroy();
    }};
  }

  open.addEventListener('click',() => {
    if (session) { close(); return; }
    content.hidden = false;
    open.textContent = 'プレビューを閉じる';
    open.setAttribute('aria-expanded','true');
    session = startSession();
  },{signal:listeners.signal});
  return {
    setChart(updated: Chart) { chart = updated; session?.sync(); },
    close,
    dispose() { close(); listeners.abort(); },
  };
}
