import type { TimedNote } from './chart'

export type Action = {
  t: number
  lane: number
  input: 'down' | 'up' | 'flick' | 'move' | 'cancel'
  target?: number
  id: number
}
export type Grade = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS'
const weights = { PERFECT: 1, GREAT: 0.75, GOOD: 0.4, MISS: 0 }
export const windowSeconds = 0.145
export const calibratedTime = (raw: number, offsetMs: number) => Math.max(0, raw - offsetMs / 1000)
function grade(delta: number): Grade {
  return delta <= 0.047 ? 'PERFECT' : delta <= 0.092 ? 'GREAT' : 'GOOD'
}

export class Judge {
  cursor = 0
  state: (Grade | undefined)[]
  active = new Map<number, { index: number; grade: Grade; position: number }>()
  private heldIndices = new Set<number>()
  counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 }
  combo = 0
  bestCombo = 0
  feedback: { grade: Grade; lane: number; t: number } | undefined
  onResolve?: (result: Grade, lane: number, kind: TimedNote['kind']) => void
  constructor(readonly notes: TimedNote[]) {
    this.state = new Array(notes.length)
  }
  private resolve(index: number, result: Grade, t: number) {
    if (this.state[index]) return
    this.state[index] = result
    this.counts[result]++
    this.combo = result === 'MISS' ? 0 : this.combo + 1
    this.bestCombo = Math.max(this.combo, this.bestCombo)
    const note = this.notes[index]
    const lane = note.to ?? note.lane
    this.feedback = { grade: result, lane, t }
    this.onResolve?.(result, lane, note.kind)
  }
  advance(t: number) {
    for (;;) {
      const index = this.cursor
      const deadline = index < this.notes.length ? this.notes[index].time + windowSeconds : Infinity
      let endingId: number | undefined
      let endingTime = Infinity
      for (const [id, hold] of this.active) {
        const end = this.notes[hold.index].end
        if (end <= t && end < endingTime) {
          endingTime = end
          endingId = id
        }
      }
      if (endingId !== undefined && endingTime <= deadline) {
        const hold = this.active.get(endingId)!
        const note = this.notes[hold.index]
        this.resolve(
          hold.index,
          note.kind === 'slide' && hold.position !== note.to ? 'MISS' : hold.grade,
          endingTime
        )
        this.heldIndices.delete(hold.index)
        this.active.delete(endingId)
      } else if (deadline < t) {
        if (!this.heldIndices.has(index)) this.resolve(index, 'MISS', deadline)
        this.cursor++
      } else {
        break
      }
    }
  }
  input(action: Action) {
    const { t, lane, input, id, target } = action
    this.advance(t)
    const hold = this.active.get(id)
    if (hold) {
      const note = this.notes[hold.index]
      if (input === 'move' && target !== undefined) hold.position = target
      if (input === 'up' || input === 'cancel') {
        this.resolve(
          hold.index,
          input !== 'cancel' && t >= note.end - 0.085 && (note.kind !== 'slide' || hold.position === note.to)
            ? hold.grade
            : 'MISS',
          t
        )
        this.heldIndices.delete(hold.index)
        this.active.delete(id)
      }
      return
    }
    if (input !== 'down' && input !== 'flick') return
    let chosen = -1
    let delta = windowSeconds
    for (let index = this.cursor; index < this.notes.length; index++) {
      const note = this.notes[index]
      if (note.time > t + windowSeconds) break
      const difference = Math.abs(t - note.time)
      if (
        note.lane !== lane ||
        this.state[index] ||
        difference > delta ||
        (note.kind === 'flick') !== (input === 'flick') ||
        this.heldIndices.has(index)
      )
        continue
      chosen = index
      delta = difference
    }
    if (chosen === -1) return
    const result = grade(delta)
    const note = this.notes[chosen]
    if (note.kind === 'hold' || note.kind === 'slide') {
      this.heldIndices.add(chosen)
      this.active.set(id, { index: chosen, grade: result, position: note.lane })
    } else this.resolve(chosen, result, t)
  }
  result() {
    const accuracy =
      (Object.keys(weights) as Grade[]).reduce((sum, key) => sum + weights[key] * this.counts[key], 0) /
      Math.max(1, this.notes.length)
    const score = Math.round(accuracy * 1_000_000)
    const rank =
      score === 1_000_000
        ? 'Ω'
        : accuracy >= 0.97
          ? 'S'
          : accuracy >= 0.9
            ? 'A'
            : accuracy >= 0.8
              ? 'B'
              : accuracy >= 0.65
                ? 'C'
                : 'D'
    return { score, accuracy, rank, combo: this.bestCombo, counts: { ...this.counts } }
  }
}
export type Result = ReturnType<Judge['result']>
