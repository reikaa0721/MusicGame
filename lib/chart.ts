import elevate from './music/elevate.json' with { type: 'json' }
import glitch from './music/glitch.json' with { type: 'json' }
import led from './music/led.json' with { type: 'json' }
import type { Track } from './catalog'

export const kinds = ['tap', 'hold', 'slide', 'flick'] as const
export type Kind = (typeof kinds)[number]
export type Note = { beat: number; lane: number; kind: Kind; length?: number; to?: number }
export type Tempo = { beat: number; bpm: number }
export type Chart = {
  tempo: Tempo[]
  beats: number
  notes: Note[]
  scroll?: { beat: number; multiplier: number }[]
}
export type TimedNote = Note & { time: number; end: number }

export function beatTime(tempo: Tempo[], beat: number): number {
  let time = 0
  for (let index = 0; index < tempo.length; index++) {
    const entry = tempo[index]
    const end = Math.min(beat, tempo[index + 1]?.beat ?? beat)
    if (end <= entry.beat) break
    time += ((end - entry.beat) * 60) / entry.bpm
  }
  return time
}

const guestScores: Record<string, number[][][]> = { elevate, glitch, led }

export function chartFor(track: Track, difficulty: number): Chart {
  const guest = guestScores[track.id]?.[difficulty]
  if (guest) return {
    tempo: [{ beat: 0, bpm: track.bpm }], beats: track.beats,
    notes: guest.map(([beat, lane, symbol, length]) => ({
      beat, lane, kind: symbol === 1 ? 'hold' : symbol === 2 ? 'flick' : 'tap', ...(length ? { length } : {}),
    })),
  }
  const notes: Note[] = []
  for (let bar = 1; bar < track.beats / 4 - 1; bar++) {
    const section = Math.floor(bar / 8)
    const lead = (bar + section + track.root) % 4
    const intense = [2, 4, 6].includes(section)
    const piano = track.genre === 'Piano'
    const breakbeat = track.genre === 'Drum & Bass'
    const pattern = piano ? [0, 1.5, 3] : breakbeat ? [0, 1, 2.5, 3] : [0, 1, 2, 3]
    const downbeats = piano ? [0, 3] : breakbeat ? [0, 2.5] : [0, 2]
    const peak = piano ? [0, 0.375, 1.5, 1.875, 3, 3.375] : [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]
    let offsets =
      [intense ? (piano ? pattern : [...downbeats, 3]) : downbeats, pattern, intense ? peak : pattern][
        difficulty
      ] ?? pattern
    // The bass ostinato in the reprise anticipates beats two and four.
    // The solo piano maintains its dotted motif and answers at +3/8.
    if (section === 4 || section === 6) {
      if (piano) offsets = [[0, 1.5, 3], [0, 1.5, 1.875, 3], peak][difficulty]
      else if (breakbeat) offsets = [[0, 2.5], [0, 1, 2.5, 3], [0, 0.5, 1, 1.5, 2.5, 3, 3.5]][difficulty]
      else if (track.genre === 'Future Bass' || track.genre === 'Electronic')
        offsets = [[0, 2], [0, 1.5, 2, 3.5], [0, 0.75, 1.5, 2, 2.75, 3, 3.5]][difficulty]
      else if (difficulty === 1 && bar % 4 === 3) offsets = [0, 1, 2, 3, 3.5]
    }
    // Leave space for the octave-down outro and its two-second amplitude fade.
    if (section === 7 && bar >= 60) offsets = difficulty === 0 ? [0] : piano ? [0, 1.5, 3] : [0, 2]
    offsets.forEach((offset, step) => {
      const lane = (lead + [0, 2, 1, 3][step % 4]) % 4
      const beat = bar * 4 + offset
      if (offset === 0 && bar % 8 === 7) {
        notes.push({
          beat,
          lane,
          kind: difficulty === 0 ? 'hold' : 'slide',
          length: 1,
          to: (lane + 1) % 4,
        })
        return
      }
      notes.push({ beat, lane, kind: difficulty > 0 && offset === 3 && bar % 4 === 2 ? 'flick' : 'tap' })
      if (difficulty === 2 && intense && offset === 0 && bar % 2 === 0) {
        notes.push({ beat, lane: (lane + 2) % 4, kind: 'tap' })
        if (bar % 8 === 0 && section >= 4) {
          notes.push(
            { beat, lane: (lane + 1) % 4, kind: 'tap' },
            { beat, lane: (lane + 3) % 4, kind: 'tap' }
          )
        }
      }
    })
  }
  const scroll =
    difficulty === 2
      ? [
          { beat: 0, multiplier: 1 },
          { beat: 64, multiplier: 1.15 },
          { beat: 96, multiplier: 0.85 },
          { beat: 128, multiplier: 1.2 },
          { beat: 160, multiplier: 1 },
          { beat: 192, multiplier: 1.25 },
          { beat: 224, multiplier: 0.9 },
        ]
      : undefined
  return { tempo: [{ beat: 0, bpm: track.bpm }], beats: track.beats, notes, scroll }
}

export function timeChart(chart: Chart): TimedNote[] {
  return chart.notes.map((note) => ({
    ...note,
    time: beatTime(chart.tempo, note.beat),
    end: beatTime(chart.tempo, note.beat + (note.length ?? 0)),
  }))
}

export function parseChart(value: unknown): Chart {
  const chart = value as Chart
  if (
    !chart ||
    !Number.isFinite(chart.beats) ||
    chart.beats < 4 ||
    chart.beats > 2048 ||
    !Array.isArray(chart.tempo) ||
    !chart.tempo.length ||
    chart.tempo.length > 128 ||
    !Array.isArray(chart.notes) ||
    chart.notes.length > 5000
  )
    throw new Error('谱面结构无效')
  const lane = (x: number) => Number.isInteger(x) && x >= 0 && x < 4
  const positions = new Set<string>()
  chart.tempo.forEach((point, index) => {
    if (
      !point ||
      !Number.isFinite(point.beat) ||
      point.beat < 0 ||
      point.beat >= chart.beats ||
      (index === 0 ? point.beat !== 0 : point.beat <= chart.tempo[index - 1].beat) ||
      !Number.isFinite(point.bpm) ||
      point.bpm < 40 ||
      point.bpm > 350
    )
      throw new Error('BPM 时间轴无效')
  })
  if (chart.scroll !== undefined) {
    if (!Array.isArray(chart.scroll) || !chart.scroll.length || chart.scroll.length > 128)
      throw new Error('变速时间轴无效')
    chart.scroll.forEach((point, index) => {
      if (
        !point ||
        !Number.isFinite(point.beat) ||
        point.beat < 0 ||
        point.beat >= chart.beats ||
        (index === 0 ? point.beat !== 0 : point.beat <= chart.scroll![index - 1].beat) ||
        !Number.isFinite(point.multiplier) ||
        point.multiplier < 0.5 ||
        point.multiplier > 2
      )
        throw new Error('变速时间轴无效')
    })
  }
  chart.notes.forEach((note) => {
    if (
      !note ||
      !Number.isFinite(note.beat) ||
      note.beat < 0 ||
      note.beat >= chart.beats ||
      !lane(note.lane) ||
      !kinds.includes(note.kind)
    )
      throw new Error('音符无效')
    if (
      (note.kind === 'hold' || note.kind === 'slide') &&
      (!Number.isFinite(note.length) || note.length! < 0.25 || note.beat + note.length! > chart.beats)
    )
      throw new Error('长音长度无效')
    if (note.kind === 'slide' && (!lane(note.to!) || note.to === note.lane))
      throw new Error('滑键目标轨道无效')
    const key = `${note.beat}/${note.lane}`
    if (positions.has(key)) throw new Error('同一拍的同一轨道存在重复音符')
    positions.add(key)
  })
  return {
    beats: chart.beats,
    tempo: chart.tempo.map(({ beat, bpm }) => ({ beat, bpm })),
    ...(chart.scroll
      ? { scroll: chart.scroll.map(({ beat, multiplier }) => ({ beat, multiplier })) }
      : {}),
    notes: chart.notes
      .map(({ beat, lane, kind, length, to }) => ({
        beat,
        lane,
        kind,
        ...(kind === 'hold' || kind === 'slide' ? { length } : {}),
        ...(kind === 'slide' ? { to } : {}),
      }))
      .sort((a, b) => a.beat - b.beat || a.lane - b.lane),
  }
}

export function timeBeat(tempo: Tempo[], time: number): number {
  let elapsed = 0
  for (let index = 0; index < tempo.length; index++) {
    const { beat, bpm } = tempo[index]
    const span = tempo[index + 1] ? ((tempo[index + 1].beat - beat) * 60) / bpm : Infinity
    if (time <= elapsed + span) return beat + ((time - elapsed) * bpm) / 60
    elapsed += span
  }
  return 0
}

export function scrollClock(chart: Chart) {
  let distance = 0
  const events = (chart.scroll ?? [{ beat: 0, multiplier: 1 }]).map((point, index, array) => {
    const time = beatTime(chart.tempo, point.beat)
    if (index > 0)
      distance += (time - beatTime(chart.tempo, array[index - 1].beat)) * array[index - 1].multiplier
    return { time, distance, multiplier: point.multiplier }
  })
  return (time: number) => {
    let index = events.length - 1
    while (index > 0 && events[index].time > time) index--
    const point = events[index]
    return point.distance + (time - point.time) * point.multiplier
  }
}
