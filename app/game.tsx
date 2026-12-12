'use client'

import { useEffect, useRef, useState } from 'react'
import { AudioClock, loadAudio } from '../lib/audio'
import { beatTime, scrollClock, timeBeat, timeChart, type Chart } from '../lib/chart'
import { calibratedTime, Judge, type Action, type Result } from '../lib/judge'
import type { Settings } from '../lib/settings'
import { palettes, type Track } from '../lib/catalog'

type Props = {
  track: Track
  chart: Chart
  settings: Settings
  finish: (result: Result, replay: Action[]) => void
  quit: () => void
  restart: () => void
}

export default function Game({ track, chart, settings, finish, quit, restart }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scenery = useRef<HTMLCanvasElement>(null)
  const hud = useRef<HTMLDivElement>(null)
  const progress = useRef<HTMLDivElement>(null)
  const clock = useRef<AudioClock | null>(null)
  const [status, setStatus] = useState<'ready' | 'loading' | 'playing' | 'paused' | 'error'>('ready')
  const [countdown, setCountdown] = useState(0)
  const [issue, setIssue] = useState('')
  const statusRef = useRef(status)
  const judge = useRef(new Judge(timeChart(chart)))
  const inputs = useRef<Action[]>([])
  const resetHolds = useRef<() => void>(() => {})
  const finishRef = useRef(finish)
  finishRef.current = finish

  function transition(next: typeof status) {
    statusRef.current = next
    setStatus(next)
  }
  async function play() {
    const resuming = statusRef.current === 'paused'
    transition('loading')
    try {
      if (!clock.current) {
        const { context, buffer } = await loadAudio('/audio/' + track.id + '.mp3')
        if (!canvas.current) return
        if (beatTime(chart.tempo, chart.beats) > buffer.duration + 0.25) {
          setIssue('谱面长度超过曲目音频，请缩短时间轴后重试。')
          transition('error')
          return
        }
        clock.current = new AudioClock(buffer, context, settings.volume, settings.hitVolume)
      }
      if (resuming) {
        for (const count of [3, 2, 1]) {
          setCountdown(count)
          await new Promise((resolve) => setTimeout(resolve, 60000 / (chart.tempo.filter(point => point.beat <= timeBeat(chart.tempo, clock.current?.position ?? 0)).at(-1)?.bpm ?? track.bpm)))
          if (!canvas.current) return
          if (document.hidden || matchMedia('(orientation: portrait) and (max-width: 1100px)').matches) {
            setCountdown(0)
            transition('paused')
            return
          }
        }
        setCountdown(0)
      }
      await clock.current.play()
      if (!canvas.current || !clock.current) return
      if (document.hidden || matchMedia('(orientation: portrait) and (max-width: 1100px)').matches) {
        clock.current.pause()
        transition('paused')
        return
      }
      transition('playing')
    } catch {
      setIssue('检查网络或下载离线资源后重试。')
      transition('error')
    }
  }
  function pause() {
    if (statusRef.current !== 'playing') return
    resetHolds.current()
    clock.current?.pause()
    transition('paused')
  }
  useEffect(() => {
    const surface = canvas.current!
    const ctx = surface.getContext('2d', { alpha: true })!
    const backdrop = scenery.current!
    const sceneryCtx = backdrop.getContext('2d')!
    const controls = new Map<
      number,
      {
        lane: number
        lastLane: number
        x: number
        y: number
        lastX: number
        lastY: number
        lastTime: number
        flicked: boolean
      }
    >()
    const keys = ['KeyD', 'KeyF', 'KeyJ', 'KeyK']
    const distance = scrollClock(chart)
    const accent = palettes[track.theme]
    const touch = matchMedia('(pointer: coarse)').matches
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const firstFlick = judge.current.notes.find(note => note.kind === 'flick')?.time
    const showFlickHint = touch && !localStorage.getItem('starwave-side-flick')
    const lanePulse = [-10, -10, -10, -10]
    const trails = Array.from({ length: 4 }, () => ({ t: -10, dx: 0, dy: 0 }))
    const keysDown = new Set<string>()
    const judgeState = judge.current
    const impacts = Array.from({ length: 4 }, () => ({ time: -1, grade: '', color: '' }))
    let milestone = -1
    judgeState.onResolve = (grade, lane, kind) => {
      const audio = clock.current
      if (!audio || statusRef.current !== 'playing') return
      const impact = impacts[lane]
      impact.time = audio.position
      impact.grade = grade
      impact.color = kind === 'flick' ? '#ff77dc' : kind === 'hold' || kind === 'slide' ? '#66ffdf' : '#ffd487'
      if (grade === 'MISS') return
      audio.hit(kind !== 'tap')
      if (judgeState.combo % 50 === 0) milestone = impact.time
    }
    const duration = beatTime(chart.tempo, chart.beats)
    const noteDistances = judgeState.notes.map((note) => ({
      start: distance(note.time),
      end: distance(note.end),
    }))
    let raf = 0
    let width = 0
    let height = 0
    let scale = 1
    let shown = -1
    let last = 0
    let checkedAt = 0
    let slowFrames = 0
    let budget = settings.quality
    let completed = false
    let size = surface.getBoundingClientRect()
    const changes = new ResizeObserver((entries) => {
      size = entries[0].contentRect
      if (size.width < size.height && size.width <= 1100) pause()
    })
    changes.observe(surface)
    let edge: CanvasGradient
    let flare: CanvasGradient
    let road: Path2D
    let borders: Path2D
    let dividers: Path2D
    let paintedStatus: typeof status | undefined
    let bottom = 0,
      center = 0,
      horizon = 0,
      line = 0
    function setupTrack() {
      bottom = Math.min(width * 0.81, height * 1.42)
      center = width * 0.5
      horizon = height * 0.02
      const safeBottom = parseFloat(getComputedStyle(surface.parentElement!).paddingBottom) || 0
      line = Math.min(height * settings.lineHeight / 100, height - safeBottom - 44)
      const runway = sceneryCtx.createLinearGradient(0, 0, 0, height)
      runway.addColorStop(0, '#170b31c7')
      runway.addColorStop(0.7, '#0f0d29ee')
      runway.addColorStop(1, '#1d1235ec')
      edge = ctx.createLinearGradient(0, 0, width, 0)
      edge.addColorStop(0, accent)
      edge.addColorStop(0.23, 'transparent')
      edge.addColorStop(0.77, 'transparent')
      edge.addColorStop(1, accent)
      flare = ctx.createLinearGradient(0, line - 63, 0, line + 20)
      flare.addColorStop(0, 'transparent')
      flare.addColorStop(0.78, accent)
      flare.addColorStop(1, 'transparent')
      road = new Path2D()
      road.moveTo(planeX(0, 0), horizon)
      road.lineTo(planeX(4, 0), horizon)
      road.lineTo(planeX(4, 1.34), planeY(1.34))
      road.lineTo(planeX(0, 1.34), planeY(1.34))
      road.closePath()
      borders = new Path2D()
      dividers = new Path2D()
      for (let lane = 0; lane <= 4; lane++) {
        const path = lane === 0 || lane === 4 ? borders : dividers
        path.moveTo(planeX(lane, 0), horizon)
        path.lineTo(planeX(lane, 1.34), planeY(1.34))
      }
      backdrop.width = surface.width
      backdrop.height = surface.height
      sceneryCtx.setTransform(scale, 0, 0, scale, 0, 0)
      sceneryCtx.fillStyle = budget ? runway : '#100b26e6'
      sceneryCtx.fill(road)
      sceneryCtx.strokeStyle = accent
      sceneryCtx.save()
      sceneryCtx.shadowColor = accent
      sceneryCtx.shadowBlur = 12 * scale
      sceneryCtx.lineWidth = 2
      sceneryCtx.stroke(borders)
      sceneryCtx.fillStyle = accent
      sceneryCtx.fillRect(planeX(0, 1), line - 2, bottom, 4)
      sceneryCtx.restore()
      sceneryCtx.strokeStyle = '#8374af85'
      sceneryCtx.stroke(dividers)
    }
    function send(
      input: Action['input'],
      lane: number,
      id: number,
      target?: number,
      eventTime?: number
    ) {
      if (statusRef.current !== 'playing' || !clock.current) return
      const lag =
        eventTime === undefined ? 0 : Math.max(0, Math.min(35, performance.now() - eventTime)) / 1000
      const t = Math.max(inputs.current[inputs.current.length - 1]?.t ?? 0, clock.current.position - lag)
      const action = { input, lane, t, id, ...(target === undefined ? {} : { target }) }
      if (input === 'down' || input === 'flick') lanePulse[lane] = clock.current.position
      const wasHolding = judgeState.active.has(id)
      inputs.current.push(action)
      judgeState.input({ ...action, t: calibratedTime(t, settings.offset) })
      if (!wasHolding && judgeState.active.has(id)) clock.current.hit(false)
    }
    function laneAt(x: number) {
      return Math.max(0, Math.min(3, Math.floor(((x - center + bottom / 2) * 4) / bottom)))
    }
    function planeX(lane: number, p: number) {
      return center + ((lane - 2) * bottom * (0.19 + 0.81 * p)) / 4
    }
    function planeY(position: number) {
      return horizon + (line - horizon) * position
    }
    function across(lane: number, p: number, color: string, thickness: number) {
      const x = planeX(lane, p)
      ctx.fillStyle = color
      ctx.fillRect(x + 2, planeY(p) - thickness * 0.5, planeX(lane + 1, p) - x - 4, thickness)
    }
    function render(now: number) {
      const rect = size
      const nextScale = Math.min(devicePixelRatio, [1, 1.25, 1.55, 2][budget] ?? 1)
      const resized = width !== rect.width || height !== rect.height || scale !== nextScale
      if (resized) {
        width = rect.width
        height = rect.height
        scale = nextScale
        surface.width = Math.max(1, Math.round(width * scale))
        surface.height = Math.max(1, Math.round(height * scale))
        ctx.setTransform(scale, 0, 0, scale, 0, 0)
        setupTrack()
      }
      const state = statusRef.current
      if (state !== 'playing' && paintedStatus === state && !resized) {
        raf = requestAnimationFrame(render)
        return
      }
      paintedStatus = state
      const time = clock.current?.position ?? 0
      if (statusRef.current === 'playing' && clock.current?.state !== 'running') pause()
      if (statusRef.current === 'playing')
        judgeState.advance(calibratedTime(time - 0.035, settings.offset))
      const visual = time - settings.visual / 1000
      const beat = timeBeat(chart.tempo, visual)
      const pulse = Math.pow(1 - (((beat % 1) + 1) % 1), 4)
      const intense = [2, 4, 6].includes(Math.floor(beat / 32))
      if (last && statusRef.current === 'playing' && now - last > 23) slowFrames++
      last = now
      if (now - checkedAt >= 650) {
        if (slowFrames > 4 && budget > 0) budget--
        slowFrames = 0
        checkedAt = now
      }
      ctx.clearRect(0, 0, width, height)
      if (budget && !reduceMotion && pulse > 0.08) {
        ctx.globalAlpha = pulse * (intense ? 0.22 : 0.09)
        ctx.fillStyle = edge
        ctx.fillRect(0, 0, width * 0.23, height)
        ctx.fillRect(width * 0.77, 0, width * 0.23, height)
        ctx.globalAlpha = 1
      }
      if (budget && !reduceMotion) {
        // Particle trails stay outside the playable lanes.
        ctx.fillStyle = accent
        for (let i = 0; i < 14 * budget; i++) {
          const phase = (i * 0.618 + time * (0.18 + (i % 5) * 0.04)) % 1
          const side = i % 2 ? 1 : -1
          const spread = width * (0.11 + (i % 13) * 0.024)
          const x = center + side * (spread + phase * bottom * 0.62)
          const y = height * phase
          ctx.globalAlpha = (0.35 + 0.4 * pulse) * Math.sin(phase * Math.PI)
          ctx.fillRect(x, y, 2, 2)
          if (i % 3 === 0) {
            ctx.fillRect(x - 3, y + 0.5, 8, 1)
            ctx.fillRect(x + 0.5, y - 3, 1, 8)
          }
        }
        ctx.globalAlpha = 1
      }
      const approach = 1.8 / settings.speed
      const here = distance(visual)
      const position = (point: number) => Math.pow(Math.max(0, 1 - (point - here) / approach), 1.55)
      const lastBeat = Math.ceil(timeBeat(chart.tempo, visual + approach * 2))
      for (let step = Math.max(0, Math.ceil(beat)); step <= lastBeat; step++) {
        const p = position(distance(beatTime(chart.tempo, step)))
        if (p <= 0) break
        const x = planeX(0, p)
        const end = planeX(4, p)
        ctx.fillStyle = step % 4 === 0 ? '#917bbd40' : '#6a608325'
        ctx.fillRect(x, planeY(p), end - x, 1)
      }
      for (let index = Math.max(0, judgeState.cursor - 24); index < judgeState.notes.length; index++) {
        const note = judgeState.notes[index]
        const points = noteDistances[index]
        if (points.start - here > approach) break
        if (judgeState.state[index] || note.end < visual - 0.22) continue
        const p = Math.min(1.27, position(points.start)),
          end = Math.min(1.27, position(points.end))
        const color =
          note.kind === 'flick'
            ? '#ff8ebe'
            : note.kind === 'hold'
              ? '#68f1eb'
              : note.kind === 'slide'
                ? '#ffbb72'
                : accent
        if (note.end > note.time) {
          const lane = note.kind === 'slide' ? note.to! : note.lane
          ctx.beginPath()
          ctx.moveTo(planeX(note.lane + 0.13, p), planeY(p))
          ctx.lineTo(planeX(note.lane + 0.87, p), planeY(p))
          ctx.lineTo(planeX(lane + 0.87, end), planeY(end))
          ctx.lineTo(planeX(lane + 0.13, end), planeY(end))
          ctx.closePath()
          ctx.fillStyle = color + '66'
          ctx.fill()
          across(lane, end, color, Math.max(3, end * 7))
          across(lane, end, '#ffffff', 1.5)
        }
        if (budget > 2) {
          ctx.globalAlpha = 0.22
          across(note.lane, p, color, Math.max(4, p * 19))
          ctx.globalAlpha = 1
        }
        const x = planeX(note.lane, p) + 3
        const y = planeY(p)
        const length = planeX(note.lane + 1, p) - x - 3
        const thickness = Math.max(3, p * 13)
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.roundRect(x, y - thickness / 2, length, thickness, thickness / 3)
        ctx.fill()
        ctx.fillStyle = '#240d4255'
        ctx.fillRect(x + 3, y + thickness * 0.18, length - 6, thickness * 0.28)
        ctx.fillStyle = '#fffaff'
        ctx.fillRect(x + 3, y - thickness * 0.36, length - 6, Math.max(1, thickness * 0.27))
        if (note.kind === 'flick') {
          ctx.fillStyle = '#fff0f9'
          ctx.textAlign = 'center'
          ctx.font = 'bold 16px system-ui'
          ctx.fillText('↔', planeX(note.lane + 0.5, p), planeY(p) - 8)
        }
      }
      for (let lane = 0; lane < 4; lane++) {
        const glow = Math.max(0, 1 - (time - lanePulse[lane]) / 0.24)
        const left = planeX(lane, 1)
        const right = planeX(lane + 1, 1)
        if (glow > 0) {
          ctx.globalAlpha = glow * 0.38
          ctx.fillStyle = flare
          ctx.fillRect(left + 3, line - 63, right - left - 6, 83)
          ctx.globalAlpha = 1
        }
        const trail = trails[lane]
        const life = 1 - (time - trail.t) / 0.18
        if (life > 0 && !reduceMotion) {
          const x = (left + right) / 2
          ctx.strokeStyle = '#ffa3d4'
          ctx.globalAlpha = life
          ctx.lineWidth = 2 + life * 3
          ctx.beginPath()
          ctx.moveTo(x, line)
          ctx.lineTo(x + trail.dx * 38, line + trail.dy * 38)
          ctx.stroke()
          ctx.globalAlpha = ctx.lineWidth = 1
        }
        across(lane, 1, '#efe7ff', 2)
        across(lane, 1.2, '#7a699b70', 1)
        ctx.font = '600 15px system-ui'
        ctx.textAlign = 'center'
        ctx.fillStyle = '#b7a6e2'
        if (time - impacts[lane].time > 0.38)
          ctx.fillText(touch ? '◇' : 'DFJK'[lane], planeX(lane + 0.5, 1.13), planeY(1.13))
      }
      for (const hold of judgeState.active.values()) {
        across(hold.position, 1, '#78fff0', 8)
        across(hold.position, 1, '#ffffff', 2)
      }
      if (judgeState.combo > 0) {
        ctx.textAlign = 'center'
        ctx.fillStyle = '#e9dbff75'
        ctx.font = '800 italic ' + Math.round(height * 0.1) + 'px system-ui'
        ctx.fillText(String(judgeState.combo), width / 2, height * 0.32)
        ctx.font = '700 10px system-ui'
        ctx.fillText('C O M B O', width / 2, height * 0.36)
      }
      if (showFlickHint && firstFlick !== undefined && time > firstFlick - 1.3 && time < firstFlick) {
        ctx.fillStyle = '#ffcee4'
        ctx.font = 'bold 14px system-ui'
        ctx.fillText('‹  横向短划  ›', center, line + 35)
      }
      if (!reduceMotion && budget && time - milestone < 0.36) {
        ctx.globalAlpha = 0.65 * (1 - (time - milestone) / 0.36)
        ctx.fillStyle = edge
        ctx.fillRect(0, 0, width, height)
        ctx.globalAlpha = 1
      }
      for (let lane = 0; lane < impacts.length; lane++) {
        const impact = impacts[lane]
        const age = time - impact.time
        if (age < 0 || age >= 0.38) continue
        const x = planeX(lane + 0.5, 1)
        const radius = bottom / 8
        const life = 1 - age / 0.38
        const expansion = 1 - life ** 3
        const miss = impact.grade === 'MISS'
        ctx.save()
        ctx.translate(x, line)
        if (!miss && !reduceMotion) {
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = life
          ctx.fillStyle = flare
          ctx.globalAlpha = life * 0.72
          ctx.fillRect(-radius, -62, radius * 2, 82)
          ctx.strokeStyle = impact.color
          ctx.fillStyle = impact.color
          ctx.lineWidth = 1 + 2 * life
          ctx.beginPath()
          ctx.ellipse(0, 0, radius * (0.25 + expansion), 3 + 14 * expansion, 0, 0, 2 * Math.PI)
          ctx.stroke()
          ctx.globalAlpha = life ** 3
          ctx.beginPath()
          ctx.moveTo(-radius, 0)
          ctx.lineTo(-6, -6)
          ctx.lineTo(0, -42)
          ctx.lineTo(6, -6)
          ctx.lineTo(radius, 0)
          ctx.lineTo(0, 9)
          ctx.fill()
          ctx.globalAlpha = life * life
          ctx.lineWidth = 2
          ctx.beginPath()
          for (let i = 0; i < 5 + budget * 4; i++) {
            const angle = i * 2.4 + lane
            const dx = Math.cos(angle) * radius
            const dy = -Math.abs(Math.sin(angle)) * (35 + (i % 4) * 14)
            ctx.moveTo(dx * expansion, dy * expansion)
            ctx.lineTo(dx * (expansion + 0.16), dy * (expansion + 0.16))
          }
          ctx.stroke()
        }
        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha = Math.min(1, life * 2)
        ctx.textAlign = 'center'
        ctx.font = '900 italic ' + Math.min(19, Math.round(radius * 0.32)) + 'px system-ui'
        ctx.strokeStyle = '#190d30'
        ctx.lineWidth = 3
        ctx.fillStyle = miss ? '#ff85a5' : impact.grade === 'PERFECT' ? '#fff9cb' : '#adfaff'
        const y = 28 + (reduceMotion ? 0 : 7 * life ** 4)
        ctx.strokeText(impact.grade, 0, y)
        ctx.fillText(impact.grade, 0, y)
        ctx.restore()
      }
      if (hud.current && now - shown > 90) {
        shown = now
        const result = judgeState.result()
        hud.current.textContent = String(result.score).padStart(7, '0')
        progress.current?.style.setProperty('--progress', String(Math.min(1, time / duration)))
      }
      if (time >= duration && !completed) {
        completed = true
        statusRef.current = 'paused'
        clock.current?.pause()
        judgeState.advance(duration + 1)
        finishRef.current(judgeState.result(), inputs.current)
        return
      }
      raf = requestAnimationFrame(render)
    }
    function pointerDown(e: PointerEvent) {
      if (statusRef.current !== 'playing' || (e.pointerType === 'mouse' && e.button !== 0)) return
      const rect = surface.getBoundingClientRect()
      const position = e.clientX - rect.left
      if (Math.abs(position - center) > bottom * 0.56) return
      const lane = laneAt(position)
      controls.set(e.pointerId, {
        lane,
        lastLane: lane,
        x: e.clientX,
        y: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastTime: e.timeStamp,
        flicked: false,
      })
      surface.setPointerCapture(e.pointerId)
      send('down', lane, e.pointerId, undefined, e.timeStamp)
    }
    function pointerMove(e: PointerEvent) {
      const current = controls.get(e.pointerId)
      if (!current) return
      const lane = laneAt(e.clientX - surface.getBoundingClientRect().left)
      if (lane !== current.lastLane) {
        send('move', current.lane, e.pointerId, lane, e.timeStamp)
        current.lastLane = lane
      }
      const travel = Math.hypot(e.clientX - current.x, e.clientY - current.y)
      const velocity =
        Math.hypot(e.clientX - current.lastX, e.clientY - current.lastY) /
        Math.max(5, e.timeStamp - current.lastTime)
      current.lastX = e.clientX
      current.lastY = e.clientY
      current.lastTime = e.timeStamp
      if (!current.flicked && travel > 21 && velocity > 0.2) {
        const trail = trails[current.lane]
        trail.t = clock.current?.position ?? 0
        trail.dx = (e.clientX - current.x) / travel
        trail.dy = (e.clientY - current.y) / travel
        send('flick', current.lane, e.pointerId, undefined, e.timeStamp)
        if (showFlickHint && !current.flicked) localStorage.setItem('starwave-side-flick', '1')
        current.flicked = true
      }
    }
    function pointerUp(e: PointerEvent) {
      const current = controls.get(e.pointerId)
      if (current) send('up', current.lane, e.pointerId, undefined, e.timeStamp)
      controls.delete(e.pointerId)
    }
    function pointerCancel(e: PointerEvent) {
      const current = controls.get(e.pointerId)
      if (!current) return
      send('cancel', current.lane, e.pointerId, undefined, e.timeStamp)
      controls.delete(e.pointerId)
    }
    function keyDown(e: KeyboardEvent) {
      if (e.code === 'Escape') {
        pause()
        return
      }
      const lane = keys.indexOf(e.code)
      if (lane < 0 || e.repeat || statusRef.current !== 'playing') return
      e.preventDefault()
      keysDown.add(e.code)
      if (!e.shiftKey)
        for (const id of judgeState.active.keys())
          if (id < 0 && id !== -1 - lane) send('move', -1 - id, id, lane, e.timeStamp)
      send(e.shiftKey ? 'flick' : 'down', lane, -1 - lane, undefined, e.timeStamp)
    }
    function keyUp(e: KeyboardEvent) {
      const lane = keys.indexOf(e.code)
      if (lane < 0) return
      keysDown.delete(e.code)
      send('up', lane, -1 - lane, undefined, e.timeStamp)
    }
    resetHolds.current = () => {
      for (const [id, pointer] of controls) send('up', pointer.lane, id)
      for (const key of keysDown) {
        const lane = keys.indexOf(key)
        send('up', lane, -1 - lane)
      }
      controls.clear()
      keysDown.clear()
    }
    function hidden() {
      if (document.hidden) pause()
    }
    const portrait = matchMedia('(orientation: portrait) and (max-width: 1100px)')
    function rotated() {
      if (portrait.matches) pause()
    }
    surface.addEventListener('pointerdown', pointerDown)
    surface.addEventListener('pointermove', pointerMove)
    surface.addEventListener('pointerup', pointerUp)
    surface.addEventListener('pointercancel', pointerCancel)
    surface.addEventListener('lostpointercapture', pointerCancel)
    window.addEventListener('keydown', keyDown)
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', hidden)
    portrait.addEventListener('change', rotated)
    raf = requestAnimationFrame(render)
    return () => {
      cancelAnimationFrame(raf)
      judgeState.onResolve = undefined
      changes.disconnect()
      clock.current?.dispose()
      clock.current = null
      surface.removeEventListener('pointerdown', pointerDown)
      surface.removeEventListener('pointermove', pointerMove)
      surface.removeEventListener('pointerup', pointerUp)
      surface.removeEventListener('pointercancel', pointerCancel)
      surface.removeEventListener('lostpointercapture', pointerCancel)
      window.removeEventListener('keydown', keyDown)
      window.removeEventListener('keyup', keyUp)
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', hidden)
      portrait.removeEventListener('change', rotated)
    }
  }, [chart, settings, track])
  return (
    <section className="stage" aria-label="游戏舞台" onContextMenu={(event) => event.preventDefault()}>
      <canvas ref={canvas} aria-label="四轨节奏游玩区域" />
      <canvas ref={scenery} aria-hidden="true" className="stage-scenery" />
      <div className="game-top">
        <button onClick={status === 'playing' ? pause : quit}>
          {status === 'playing' ? 'Ⅱ 暂停' : '‹ 退出'}
        </button>
        <div>
          <b>{track.name}</b>
          <small>{track.title}</small>
        </div>
        <div ref={hud} className="game-hud">
          0000000
        </div>
      </div>
      <div ref={progress} className="game-progress" />
      {status !== 'playing' && (
        <div className="stage-overlay">
          <div>
            <p className="eyebrow">STARWAVE CIRCUIT</p>
            <h2>
              {status === 'paused'
                ? '讯号已暂停'
                : status === 'loading'
                  ? countdown || '正在加载音频'
                  : status === 'error'
                    ? '音频连接失败'
                    : track.name}
            </h2>
            {status === 'ready' && <p>音符到线时触击 · ↔ 在轨道内向左右短划 · 键盘 D F J K</p>}
            {status === 'error' && <p>{issue}</p>}
            <div className="button-line">
              {status !== 'loading' && (
                <button className="primary" onClick={play}>
                  {status === 'paused' ? '继续游玩' : status === 'error' ? '重新加载' : '启动演奏'}{' '}
                  <span>↗</span>
                </button>
              )}
              {status === 'paused' && <button onClick={restart}>重新开始</button>}
              <button onClick={quit}>返回</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
