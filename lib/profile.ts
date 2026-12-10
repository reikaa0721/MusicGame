import type { Result } from './judge'

export type RecordEntry = Pick<Result, 'score' | 'accuracy' | 'rank' | 'combo'>
export type Profile = {
  id: string
  name: string
  role: string
  xp: number
  plays: number
  records: { [key: string]: RecordEntry }
  achievements: string[]
}
export const achievements = [
  ['first', '初次连接', '完成一首演奏'],
  ['five', '追星者', '完成五次演奏'],
  ['combo', '连续讯号', '完成 50 连击'],
  ['stellar', '星辉级', '以 97% 准确率完成一首曲目'],
] as const
export function earned(plays: number, bestCombo: number, accuracy: number) {
  const values = [plays > 0, plays >= 5, bestCombo >= 50, accuracy >= 0.97]
  return achievements.filter((_, index) => values[index]).map((entry) => entry[0])
}
