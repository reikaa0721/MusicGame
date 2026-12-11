import { chromium, devices, type Page } from '@playwright/test'
import { appendFile, mkdir } from 'node:fs/promises'
import { tracks, difficulties, type Track } from '../lib/catalog'
import { beatTime, chartFor, timeChart } from '../lib/chart'

type Stats = { span: number; frames: number; maxGap: number; audioDuration: number }
type TestWindow = Window & {
  runAudio?: { context: BaseAudioContext; start: number; duration: number }
  soakStats?: Stats
}
const base = process.env.BASE_URL ?? 'http://127.0.0.1:3000'
const path = process.env.SOAK_OUTPUT ?? 'artifacts/soak.ndjson'
const launched = Date.now()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined })
const desktop = await browser.newContext({ viewport: { width: 1280, height: 720 } })
const mobile = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 915, height: 412 } })
const wide = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 932, height: 430 } })
await Promise.all(
  [desktop, mobile, wide].map((context) =>
    context.addInitScript(() => {
      localStorage.setItem('starwave-settings', JSON.stringify({ quality: 0 }))
      const original = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (
        ...args: Parameters<AudioBufferSourceNode['start']>
      ) {
        const runtime = window as TestWindow
        if ((this.buffer?.duration ?? 0) > 1) runtime.runAudio = {
          context: this.context,
          start: args[0] ?? 0,
          duration: this.buffer?.duration ?? 0,
        }
        original.apply(this, args)
      }
    })
  )
)
await mkdir('artifacts', { recursive: true })

async function exercise(page: Page, track: Track, level: number, kind: string) {
  const chart = chartFor(track, level)
  const duration = beatTime(chart.tempo, chart.beats)
  const notes = timeChart(chart)
  const started = Date.now()
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: '进入回路' }).click()
  await page.getByRole('button', { name: '开始演奏' }).click()
  await page.getByRole('tab', { name: track.name, exact: true }).click()
  await page.getByRole('button', { name: new RegExp(difficulties[level]) }).click()
  await page.getByRole('button', { name: /^演奏/ }).click()
  await page.getByRole('button', { name: '启动演奏' }).click()
  await page.getByRole('button', { name: 'Ⅱ 暂停' }).waitFor()
  await page.evaluate(
    ({ notes, duration }) => {
      const runtime = window as TestWindow
      const audio = runtime.runAudio
      if (!audio) throw new Error('No source started')
      const laneCodes = ['KeyD', 'KeyF', 'KeyJ', 'KeyK']
      type Stimulus = { t: number; lane: number; down: boolean; shift?: boolean }
      const queue: Stimulus[] = []
      for (const note of notes) {
        queue.push({ t: note.time, lane: note.lane, down: true, shift: note.kind === 'flick' })
        const end = note.length ? note.end + 0.006 : note.time + 0.025
        if (note.kind === 'slide') {
          queue.push(
            { t: note.end - 0.105, lane: note.to!, down: true },
            { t: note.end - 0.075, lane: note.to!, down: false }
          )
        }
        queue.push({ t: end, lane: note.lane, down: false })
      }
      queue.sort((a, b) => a.t - b.t)
      let cursor = 0
      const timer = setInterval(() => {
        const t = audio.context.currentTime - audio.start
        while (queue[cursor] && queue[cursor].t <= t) {
          const event = queue[cursor++]
          window.dispatchEvent(
            new KeyboardEvent(event.down ? 'keydown' : 'keyup', {
              code: laneCodes[event.lane],
              shiftKey: event.shift,
              bubbles: true,
              cancelable: true,
            })
          )
        }
        if (t >= duration + 0.3) clearInterval(timer)
      }, 4)
      let previous = 0,
        frames = 0,
        maxGap = 0
      const sampler = {
        measure(now: number) {
          if (previous) maxGap = Math.max(maxGap, now - previous)
          previous = now
          frames++
          const span = audio.context.currentTime - audio.start
          runtime.soakStats = { span, frames, maxGap, audioDuration: audio.duration }
          if (span < duration) requestAnimationFrame(sampler.measure)
        },
      }
      requestAnimationFrame(sampler.measure)
    },
    { notes, duration }
  )
  await page.getByRole('heading', { name: '演奏完成' }).waitFor({ timeout: (duration + 25) * 1000 })
  const stats = await page.evaluate(() => (window as TestWindow).soakStats!)
  const score = Number(await page.locator('.result-info h2').textContent())
  const grades = await page.locator('.judgments div strong').allTextContents()
  if (grades.reduce((sum, n) => sum + Number(n), 0) !== notes.length)
    throw new Error('Not every note received a judgment')
  if (Math.abs(stats.audioDuration - duration) > 0.06)
    throw new Error('Decoded audio length differs from chart')
  if (score < 980000) throw new Error('Unexpected automation score ' + score + ' / ' + grades.join('/'))
  return {
    track: track.id,
    level: difficulties[level],
    kind,
    score,
    grades: grades.map(Number),
    notes: notes.length,
    seconds: duration,
    wallSeconds: (Date.now() - started) / 1000,
    fps: Math.round(stats.frames / stats.span),
    maxFrameMs: stats.maxGap,
    decodedSeconds: stats.audioDuration,
  }
}

try {
  const jobs = tracks.flatMap((track) => [0, 1, 2].map((level) => ({ track, level, kind: 'desktop' })))
  for (const track of tracks) jobs.push({ track, level: 2, kind: 'mobile' })
  const from = Number(process.env.SOAK_FROM ?? 0)
  const to = Number(process.env.SOAK_TO ?? jobs.length)
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > jobs.length || from >= to)
    throw new Error('Invalid soak range')
  let failures = 0
  for (let i = from; i < to; i++) {
    const job = jobs[i]
    const page = await (job.kind === 'desktop' ? desktop : i % 2 === 0 ? mobile : wide).newPage()
    try {
      const result = await exercise(page, job.track, job.level, job.kind)
      const line = JSON.stringify({
        index: i + 1,
        elapsedSeconds: Math.round((Date.now() - launched) / 1000),
        ...result,
      })
      await appendFile(path, line + '\n')
      console.log(line)
    } catch (error) {
      failures++
      const line = JSON.stringify({
        index: i + 1,
        track: job.track.id,
        level: job.level,
        kind: job.kind,
        error: (error as Error).message,
      })
      await appendFile(path, line + '\n')
      console.log(line)
    } finally {
      await page.close()
    }
  }
  if (failures) process.exitCode = 1
} finally {
  await browser.close()
}
