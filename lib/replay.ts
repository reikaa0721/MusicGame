import { z } from 'zod'
import { beatTime, timeChart, type Chart } from './chart'
import { calibratedTime, Judge } from './judge'

const action = z
  .object({
    t: z.number().min(0).max(3600),
    lane: z.number().int().min(0).max(3),
    input: z.enum(['down', 'up', 'flick', 'move', 'cancel']),
    target: z.number().int().min(0).max(3).optional(),
    id: z
      .number()
      .int()
      .min(-4)
      .max(2 ** 31 - 1),
  })
  .strict()
export const replaySchema = z
  .object({
    ticket: z.uuid(),
    offset: z.number().int().min(-250).max(250),
    actions: z.array(action).max(16000),
  })
  .strict()
export function replayChart(chart: Chart, payload: z.infer<typeof replaySchema>, elapsed: number) {
  const duration = beatTime(chart.tempo, chart.beats)
  if (elapsed < duration - 0.8 || elapsed > 7 * 86400) throw new Error('演奏时间与谱面长度不一致')
  const judge = new Judge(timeChart(chart))
  const held = new Map<number, number>()
  let last = 0
  let simultaneous = 0
  let bucket = -1
  let eventCount = 0
  for (const event of payload.actions) {
    if (event.t < last || event.t > duration + 0.26) throw new Error('输入时间轴无效')
    simultaneous = event.t === last ? simultaneous + 1 : 1
    const currentBucket = Math.floor(event.t * 10)
    if (currentBucket !== bucket) {
      bucket = currentBucket
      eventCount = 0
    }
    if (simultaneous > 48 || ++eventCount > 80) throw new Error('输入密度异常')
    if (event.id < 0 && event.id !== -1 - event.lane) throw new Error('键盘轨道无效')
    const lane = held.get(event.id)
    if (event.input === 'down') {
      if (lane !== undefined) throw new Error('触点重复按下')
      held.set(event.id, event.lane)
    } else if (event.input === 'up' || event.input === 'cancel') {
      if (event.id >= 0 && lane !== event.lane) throw new Error('触点释放无效')
      held.delete(event.id)
    } else if (
      (event.id >= 0 && lane !== event.lane) ||
      (event.input === 'move' && (lane !== event.lane || event.target === undefined))
    ) {
      throw new Error('触点路径无效')
    }
    judge.input({ ...event, t: calibratedTime(event.t, payload.offset) })
    last = event.t
  }
  judge.advance(duration + 1)
  return judge.result()
}
