/** Positive compensation subtracts the measured input delay; never shifts the video clock. */
export function compensateInput(time: number, delayMs: number, playbackRate = 1): number { return time - delayMs / 1000 * playbackRate; }

/** Convert bounded event delivery lag from wall time to video seconds. */
export function eventDelaySeconds(now: number, timeStamp: number | undefined, playbackRate: number, continuousSince: number): number {
  if (timeStamp === undefined || !Number.isFinite(timeStamp) || timeStamp <= 0 || timeStamp > now || timeStamp < continuousSince) return 0;
  return Math.min(100, now - timeStamp) / 1000 * playbackRate;
}
