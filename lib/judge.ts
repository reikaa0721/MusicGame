import type { TimedNote } from './chart'

export type Action = { t:number; lane:number; input:'down'|'up'|'flick'|'move'; target?:number; id:number }
export type Grade = 'PERFECT'|'GREAT'|'GOOD'|'MISS'
const weights = {PERFECT:1, GREAT:.75, GOOD:.4, MISS:0}
export const windowSeconds = .145
function grade(delta:number): Grade {
  return delta <= .047 ? 'PERFECT' : delta <= .092 ? 'GREAT' : 'GOOD'
}

export class Judge {
  cursor = 0
  state: (Grade | undefined)[]
  active = new Map<number,{index:number; grade:Grade; moved:boolean}>()
  counts = {PERFECT:0, GREAT:0, GOOD:0, MISS:0}
  combo = 0
  bestCombo = 0
  feedback: {grade:Grade; lane:number; t:number} | undefined
  constructor(readonly notes: TimedNote[]) { this.state = new Array(notes.length) }
  private resolve(index:number, result:Grade, t:number) {
    if (this.state[index]) return
    this.state[index] = result
    this.counts[result]++
    this.combo = result === 'MISS' ? 0 : this.combo + 1
    this.bestCombo = Math.max(this.combo,this.bestCombo)
    this.feedback = {grade:result, lane:this.notes[index].lane, t}
  }
  advance(t:number) {
    for (const [id, hold] of this.active) {
      const note = this.notes[hold.index]
      if (t >= note.end) {
        this.resolve(hold.index, note.kind === 'slide' && !hold.moved ? 'MISS' : hold.grade, note.end)
        this.active.delete(id)
      }
    }
    const held = new Set([...this.active.values()].map(hold=>hold.index))
    while (this.cursor < this.notes.length && t - this.notes[this.cursor].time > windowSeconds) {
      if (!held.has(this.cursor)) this.resolve(this.cursor,'MISS',t)
      this.cursor++
    }
  }
  input(action:Action) {
    const {t,lane,input,id,target} = action
    this.advance(t)
    const hold = this.active.get(id)
    if (hold) {
      const note = this.notes[hold.index]
      if (input === 'move' && target === note.to) hold.moved = true
      if (input === 'up') {
        this.resolve(hold.index, t >= note.end - .085 && (note.kind !== 'slide' || hold.moved) ? hold.grade : 'MISS', t)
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
      if (note.lane !== lane || this.state[index] || difference > delta || (note.kind === 'flick') !== (input === 'flick') || [...this.active.values()].some(value => value.index === index)) continue
      chosen = index
      delta = difference
    }
    if (chosen === -1) return
    const result = grade(delta)
    const note = this.notes[chosen]
    if (note.kind === 'hold' || note.kind === 'slide') this.active.set(id,{index:chosen,grade:result,moved:false})
    else this.resolve(chosen,result,t)
  }
  result() {
    const accuracy = (Object.keys(weights) as Grade[]).reduce((sum, key)=>sum+weights[key]*this.counts[key],0) / Math.max(1,this.notes.length)
    const score = Math.round(accuracy * 1_000_000)
    const rank = score === 1_000_000 ? 'Ω' : accuracy >= .97 ? 'S' : accuracy >= .9 ? 'A' : accuracy >= .8 ? 'B' : accuracy >= .65 ? 'C' : 'D'
    return {score, accuracy, rank, combo:this.bestCombo, counts:{...this.counts}}
  }
}
export type Result = ReturnType<Judge['result']>
