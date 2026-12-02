/** Keep these tiers in sync with rs_message in server/share-common.php. */
export function resultMessage(totalScore: number): string {
  if (totalScore >= 1_200_000) return `${Math.floor(totalScore / 50_000) * 5}万点突破のLIVE！`;
  if (totalScore >= 1_150_000) return '伝説のLIVE！';
  if (totalScore >= 1_100_000) return '圧巻のLIVE！';
  if (totalScore >= 1_050_000) return '会場総立ちのLIVE！';
  if (totalScore >= 1_000_000) return '100万点達成のLIVE！';
  if (totalScore >= 950_000) return '最高なLIVE！';
  if (totalScore >= 900_000) return '熱狂のLIVE！';
  if (totalScore >= 850_000) return '大盛り上がりのLIVE！';
  if (totalScore >= 800_000) return '歓声が響くLIVE！';
  if (totalScore >= 750_000) return 'ノリノリのLIVE！';
  if (totalScore >= 700_000) return 'いい感じのLIVE！';
  if (totalScore >= 500_000) return 'レスが届いたLIVE！';
  return 'また一緒にLIVEしよう！';
}
