'use client'

import { useEffect, useRef, useState } from 'react'

export default function Calibration({ onApply, offset }: { offset: number; onApply: (offset: number) => void }) {
  const [samples, setSamples] = useState<number[]>([])
  const [running, setRunning] = useState(false)
  const lastBeat = useRef(-1)
  const clock = useRef<{
    audio: AudioContext
    start: number
    timer: ReturnType<typeof setInterval>
  } | null>(null)
  function stop() {
    if (clock.current) {
      clearInterval(clock.current.timer)
      void clock.current.audio.close()
      clock.current = null
    }
  }
  useEffect(() => stop, [])
  async function start() {
    stop()
    const audio = new AudioContext({ latencyHint: 'interactive' })
    await audio.resume()
    const start = audio.currentTime + 0.6
    let next = start
    const schedule = () => {
      while (next < audio.currentTime + 0.16) {
        const sound = audio.createOscillator(),
          shape = audio.createGain()
        sound.frequency.value = 850
        sound.connect(shape).connect(audio.destination)
        shape.gain.setValueAtTime(0.16, next)
        shape.gain.exponentialRampToValueAtTime(0.0001, next + 0.045)
        sound.start(next)
        sound.stop(next + 0.05)
        next += 0.6
      }
    }
    clock.current = { audio, start, timer: setInterval(schedule, 60) }
    lastBeat.current = -1
    setSamples([])
    setRunning(true)
  }
  const sorted = [...samples].sort((a, b) => a - b)
  const result = Math.max(-250, Math.min(250, sorted[Math.floor(sorted.length / 2)] ?? 0))
  return (
    <article className="calibration">
      <p className="eyebrow">LATENCY LAB</p>
      <h2>节拍校准</h2>
      <p>连接常用扬声器或耳机。听到短音时点击，每次更换设备后重新测量。</p>
      <div className="button-line">
        <button onClick={() => void start()}>{running ? '重新测量' : '播放节拍'}</button>
        {running && (
          <button
            onPointerDown={() => {
              const current = clock.current
              if (current) {
                const elapsed = current.audio.currentTime - current.start
                const beat = Math.round(elapsed / 0.6)
                if (elapsed <= -0.2 || beat === lastBeat.current) return
                lastBeat.current = beat
                setSamples((previous) => [
                    ...previous.slice(-7),
                    Math.round((elapsed - Math.round(elapsed / 0.6) * 0.6) * 1000),
                  ])
              }
            }}
          >
            跟拍 {samples.length}/8
          </button>
        )}
      </div>
      {samples.length >= 8 && (
        <button
          className="primary"
          onClick={() => {
            onApply(result)
            stop()
            setRunning(false)
          }}
        >
          当前 {offset} ms → 应用 {result} ms
        </button>
      )}
    </article>
  )
}
