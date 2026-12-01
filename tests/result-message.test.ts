import {expect,it} from 'vitest';
import {resultMessage} from '../src/result-message';
const tiers = [
  [0, 'また一緒にLIVEしよう！'],
  [500_000, 'レスが届いたLIVE！'],
  [700_000, 'いい感じのLIVE！'],
  [750_000, 'ノリノリのLIVE！'],
  [800_000, '歓声が響くLIVE！'],
  [850_000, '大盛り上がりのLIVE！'],
  [900_000, '熱狂のLIVE！'],
  [950_000, '最高なLIVE！'],
  [1_000_000, '100万点達成のLIVE！'],
  [1_050_000, '会場総立ちのLIVE！'],
  [1_100_000, '圧巻のLIVE！'],
  [1_150_000, '伝説のLIVE！'],
  [1_200_000, '120万点突破のLIVE！'],
  [1_250_000, '125万点突破のLIVE！'],
] as const;

it.each(tiers.flatMap(([score, message], index) => {
  const next = tiers[index + 1];
  return next ? [[score, message] as const, [next[0] - 1, message] as const] : [[score, message] as const];
}))('uses total score %s for the result message', (score, message) => {
  expect(resultMessage(score)).toBe(message);
});
