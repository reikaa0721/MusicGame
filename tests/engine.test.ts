import test from 'node:test'
import assert from 'node:assert/strict'
import { tracks } from '../lib/catalog'
import { beatTime, chartFor, parseChart, timeChart, type Chart } from '../lib/chart'
import { Judge, type Action } from '../lib/judge'
import { replayChart, replaySchema } from '../lib/replay'
import { AudioClock } from '../lib/audio'

const chart: Chart = {
  beats: 20,
  tempo: [
    { beat: 0, bpm: 120 },
    { beat: 8, bpm: 160 },
  ],
  notes: [
    { beat: 2, lane: 0, kind: 'tap' },
    { beat: 2, lane: 1, kind: 'tap' },
    { beat: 4, lane: 1, kind: 'hold', length: 1 },
    { beat: 6, lane: 2, kind: 'slide', to: 3, length: 1 },
    { beat: 10, lane: 2, kind: 'flick' },
  ],
}
const actions: Action[] = [
  { t: 1, lane: 0, input: 'down', id: 1 },
  { t: 1, lane: 1, input: 'down', id: 2 },
  { t: 1.05, lane: 0, input: 'up', id: 1 },
  { t: 1.06, lane: 1, input: 'up', id: 2 },
  { t: 2, lane: 1, input: 'down', id: 3 },
  { t: 2.5, lane: 1, input: 'up', id: 3 },
  { t: 3, lane: 2, input: 'down', id: 4 },
  { t: 3.3, lane: 2, input: 'move', target: 3, id: 4 },
  { t: 3.5, lane: 2, input: 'up', id: 4 },
  { t: 4.68, lane: 2, input: 'down', id: 5 },
  { t: 4.75, lane: 2, input: 'flick', id: 5 },
]
const payload = { ticket: 'a9fde134-e503-4e20-a15c-8b41ddc730fd', offset: 0, actions }
test('All catalog charts are valid and sorted and have unique simultaneous lanes', () => {
  for (const track of tracks)
    for (let difficulty = 0; difficulty < 3; difficulty++) {
      const compiled = timeChart(parseChart(chartFor(track, difficulty)))
      assert.ok(compiled.length / ((track.beats * 60) / track.bpm) > 0.8)
      assert.ok(compiled.every((note, i) => i === 0 || note.time >= compiled[i - 1].time))
      assert.ok(compiled.every((note) => note.end < (track.beats * 60) / track.bpm))
    }
})
test('BPM segments integrate into the transport clock', () => {
  assert.equal(beatTime(chart.tempo, 10), 4.75)
  assert.equal(beatTime(chart.tempo, 20), 8.5)
  assert.throws(() => parseChart({ ...chart, tempo: [{ beat: 1, bpm: 120 }] }))
  assert.throws(() => parseChart({ ...chart, notes: [...chart.notes, chart.notes[0]] }))
})
test('multitouch and all four mechanics reach the same replay score', () => {
  const judge = new Judge(timeChart(chart))
  for (const action of actions) judge.input(action)
  judge.advance(9)
  assert.deepEqual(judge.result(), replayChart(chart, replaySchema.parse(payload), 9))
  assert.equal(judge.result().score, 1_000_000)
  assert.equal(judge.result().combo, 5)
})
test('timing levels, early release, and missed slide path', () => {
  const judge = new Judge(timeChart(chart))
  judge.input({ ...actions[0], t: 0.93 })
  judge.input({ ...actions[1], t: 1.11 })
  judge.input(actions[4])
  judge.input({ ...actions[5], t: 2.1 })
  judge.input(actions[6])
  judge.advance(9)
  assert.deepEqual(judge.result().counts, { PERFECT: 0, GREAT: 1, GOOD: 1, MISS: 3 })
})
test('replay rejects impossible duration, injected score and malformed touch input', () => {
  assert.throws(() => replayChart(chart, payload, 2))
  assert.throws(() => replaySchema.parse({ ...payload, score: 1_000_000 }))
  assert.throws(() => replayChart(chart, { ...payload, actions: [actions[10]] }, 9))
  assert.throws(() => replayChart(chart, { ...payload, actions: [...actions].reverse() }, 9))
})
test('audio transport uses context time and resumes at the exact paused offset', async () => {
  const starts: number[] = []
  const context = {
    currentTime: 10,
    sampleRate: 44100,
    createBuffer: (_: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createGain: () => ({ gain: { value: 0 }, connect() {}, disconnect() {} }),
    createBufferSource: () => ({
      connect() {},
      disconnect() {},
      stop() {},
      start(_time: number, offset: number) {
        starts.push(offset)
      },
    }),
    async resume() {},
  }
  const clock = new AudioClock({ duration: 60 } as AudioBuffer, context as unknown as AudioContext, 0.6)
  await clock.play()
  context.currentTime = 12.25
  assert.equal(clock.position, 2.25)
  clock.pause()
  context.currentTime = 25
  assert.equal(clock.position, 2.25)
  await clock.play()
  context.currentTime = 26.25
  assert.equal(clock.position, 3.5)
  assert.deepEqual(starts, [0, 2.25])
  clock.dispose()
})

test('miss and long-note resolution order is independent of visual frame pacing', () => {
  const fixture: Chart = {
    tempo: [{ beat: 0, bpm: 60 }],
    beats: 10,
    notes: [
      { beat: 1, kind: 'tap', lane: 0 },
      { beat: 2, kind: 'hold', lane: 1, length: 2 },
      { beat: 3, kind: 'tap', lane: 2 },
      { beat: 5, kind: 'tap', lane: 0 },
    ],
  }
  const stimuli: Action[] = [
    { t: 1, input: 'down', lane: 0, id: 1 },
    { t: 2, input: 'down', lane: 1, id: 2 },
    { t: 5, input: 'down', lane: 0, id: 3 },
  ]
  const snapshots = [1 / 60, 1 / 120, 1 / 9].map((interval) => {
    const judge = new Judge(timeChart(fixture))
    let next = 0
    for (let t = 0; t < 10; t += interval) {
      while (stimuli[next] && stimuli[next].t <= t) judge.input(stimuli[next++])
      judge.advance(t)
    }
    return judge.result()
  })
  assert.deepEqual(snapshots[0], snapshots[1])
  assert.deepEqual(snapshots[1], snapshots[2])
  assert.equal(snapshots[0].combo, 2)
})

test('a calibrated replay reconstructs grades from raw audio timestamps', () => {
  const calibrated = {
    ...payload,
    offset: 100,
    actions: actions.map((event) => ({ ...event, t: event.t + 0.1 })),
  }
  assert.equal(replayChart(chart, calibrated, 9).score, 1_000_000)
})

test('canceling just one of four fingers releases its hold without awarding the tail', () => {
  const chord: Chart = { beats: 8, tempo: [{beat:0,bpm:120}], notes: [0,1,2,3].map(lane => ({
    beat: 2, lane, kind: 'hold', length: 2,
  })) }
  const events: Action[] = [0,1,2,3].map(lane => ({t:1,lane,id:lane+1,input:'down'}))
  events.push({t:1.96,lane:1,id:2,input:'cancel'})
  const judge = new Judge(timeChart(chord))
  events.forEach(event => judge.input(event))
  assert.equal(judge.active.size,3)
  judge.advance(4)
  assert.equal(judge.counts.PERFECT,3)
  assert.equal(judge.counts.MISS,1)
  assert.deepEqual(judge.result(),replayChart(chord,{...payload,actions:events},4))
})

test('RED SHIFT EXPERT preserves every grade and combo across rendering schedules', () => {
  const score = chartFor(tracks.find(track => track.id === 'redshift')!, 2)
  const notes = timeChart(score)
  const events: Action[] = []
  notes.forEach((note, index) => {
    const id = index + 1
    events.push({t:note.time, lane:note.lane, id, input:'down'})
    if (note.kind === 'flick') events.push({t:note.time, lane:note.lane, id, input:'flick'})
    if (note.kind === 'slide') events.push({t:note.end-0.1, lane:note.lane, target:note.to, id, input:'move'})
    events.push({t:note.end+0.01, lane:note.lane, id, input:'up'})
  })
  events.sort((a,b) => a.t-b.t)
  const duration = beatTime(score.tempo, score.beats)
  const server = replayChart(score, {...payload, actions:events}, duration)
  const grades: (string | undefined)[][] = []
  for (const hz of [30, 47, 60, 120]) {
    const judge = new Judge(notes)
    let next = 0
    for (let frame = 0; frame <= duration + 1; frame += 1/hz) {
      while (next < events.length && events[next].t <= frame) judge.input(events[next++])
      judge.advance(frame)
    }
    assert.deepEqual(judge.result(), server)
    grades.push(judge.state)
  }
  for (const table of grades) assert.deepEqual(table, grades[0])
})
