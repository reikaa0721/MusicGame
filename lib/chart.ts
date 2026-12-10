import type { Track } from './catalog'

export const kinds = ['tap', 'hold', 'slide', 'flick'] as const
export type Kind = typeof kinds[number]
export type Note = { beat: number; lane: number; kind: Kind; length?: number; to?: number }
export type Tempo = { beat: number; bpm: number }
export type Chart = { tempo: Tempo[]; beats: number; notes: Note[] }
export type TimedNote = Note & { time: number; end: number }

export function beatTime(tempo: Tempo[], beat: number): number {
  let time = 0
  for (let index = 0; index < tempo.length; index++) {
    const entry = tempo[index]
    const end = Math.min(beat, tempo[index + 1]?.beat ?? beat)
    if (end <= entry.beat) break
    time += (end - entry.beat) * 60 / entry.bpm
  }
  return time
}

export function chartFor(track: Track, difficulty: number): Chart {
  const notes: Note[] = []
  for (let bar = 1; bar < track.beats / 4 - 1; bar++) {
    const section = Math.floor(bar / 8)
    const lead = (bar + section + track.root) % 4
    const intense = [2, 4, 6].includes(section)
    const pattern = track.genre === 'Piano' ? [0, 1.5, 3] : track.genre === 'Drum & Bass' ? [0, 1, 2.5, 3] : [0, 1, 2, 3]
    const offsets = difficulty === 0 ? (intense ? [0, 2, 3] : [0, 2]) : difficulty === 2 && intense ? [0, .5, 1, 1.5, 2, 2.5, 3, 3.5] : pattern
    offsets.forEach((offset, step) => {
      const lane = (lead + [0, 2, 1, 3][step % 4]) % 4
      const beat = bar * 4 + offset
      if (offset === 0 && bar % 8 === 7) {
        notes.push({beat, lane, kind: difficulty === 0 ? 'hold' : 'slide', length: 1, to: (lane + 1) % 4})
        return
      }
      notes.push({beat, lane, kind: difficulty > 0 && offset === 3 && bar % 4 === 2 ? 'flick' : 'tap'})
      if (difficulty === 2 && intense && offset === 0 && bar % 2 === 0) notes.push({beat, lane:(lane + 2) % 4, kind:'tap'})
    })
  }
  return {tempo:[{beat:0, bpm:track.bpm}], beats:track.beats, notes}
}

export function timeChart(chart: Chart): TimedNote[] {
  return chart.notes.map(note => ({...note, time:beatTime(chart.tempo,note.beat), end:beatTime(chart.tempo,note.beat + (note.length ?? 0))}))
}

export function parseChart(value: unknown): Chart {
  const chart = value as Chart
  if (!chart || !Number.isFinite(chart.beats) || chart.beats < 4 || chart.beats > 2048 || !Array.isArray(chart.tempo) || !chart.tempo.length || chart.tempo.length > 128 || !Array.isArray(chart.notes) || chart.notes.length > 5000) throw new Error('谱面结构无效')
  const lane = (x: number) => Number.isInteger(x) && x >= 0 && x < 4
  const positions = new Set<string>()
  chart.tempo.forEach((point, index) => {
    if (!point || !Number.isFinite(point.beat) || point.beat < 0 || point.beat >= chart.beats || (index === 0 ? point.beat !== 0 : point.beat <= chart.tempo[index-1].beat) || !Number.isFinite(point.bpm) || point.bpm < 40 || point.bpm > 350) throw new Error('BPM 时间轴无效')
  })
  chart.notes.forEach(note => {
    if (!note || !Number.isFinite(note.beat) || note.beat < 0 || note.beat >= chart.beats || !lane(note.lane) || !kinds.includes(note.kind)) throw new Error('音符无效')
    if ((note.kind === 'hold' || note.kind === 'slide') && (!Number.isFinite(note.length) || note.length! < .25 || note.beat + note.length! > chart.beats)) throw new Error('长音长度无效')
    if (note.kind === 'slide' && (!lane(note.to!) || note.to === note.lane)) throw new Error('滑键目标轨道无效')
    const key = `${note.beat}/${note.lane}`
    if (positions.has(key)) throw new Error('同一拍的同一轨道存在重复音符')
    positions.add(key)
  })
  return {...chart, notes:[...chart.notes].sort((a,b)=>a.beat-b.beat)}
}
