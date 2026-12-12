import { useEffect, useRef, type MouseEvent } from 'react'
import { getAudioContext } from '../lib/audio'
import type { Settings } from '../lib/settings'

function chime(notes: number[], volume: number) {
  if (!volume) return
  const context = getAudioContext()
  notes.forEach((frequency, step) => {
    const start = context.currentTime + step * 0.055
    const voice = context.createOscillator()
    const gain = context.createGain()
    voice.frequency.value = frequency
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume * 0.22, start + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18)
    voice.connect(gain).connect(context.destination)
    voice.start(start)
    voice.stop(start + 0.19)
  })
}

export function useMenuAudio(screen: string, settings: Settings) {
  const theme = useRef<AudioBuffer | null>(null)
  const active = ['home', 'characters', 'profile', 'board', 'tutorial'].includes(screen)
  useEffect(() => {
    if (screen === 'result') chime([554, 659, 830, 1109], settings.uiVolume)
  }, [screen, settings.uiVolume])
  useEffect(() => {
    if (!active || !settings.menuVolume) return
    const context = getAudioContext()
    const gain = context.createGain()
    gain.connect(context.destination)
    let source: AudioBufferSourceNode | undefined
    let disposed = false
    async function play() {
      if (!theme.current) {
        const response = await fetch('/theme.mp3')
        if (!response.ok) return
        theme.current = await context.decodeAudioData(await response.arrayBuffer())
      }
      if (disposed || document.hidden || source) return
      source = context.createBufferSource()
      source.buffer = theme.current
      source.loop = true
      source.loopEnd = Math.min(38.4, theme.current.duration)
      source.connect(gain)
      gain.gain.setValueAtTime(0, context.currentTime)
      gain.gain.linearRampToValueAtTime(settings.menuVolume, context.currentTime + 0.35)
      source.start()
    }
    function sync() {
      if (document.hidden) {
        source?.stop()
        source = undefined
      } else {
        void play().catch(() => {})
      }
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', sync)
      gain.gain.cancelScheduledValues(context.currentTime)
      gain.gain.setTargetAtTime(0, context.currentTime, 0.022)
      source?.stop(context.currentTime + 0.12)
    }
  }, [active, settings.menuVolume])

  return (event: MouseEvent<HTMLElement>) => {
    const button = (event.target as Element).closest('button')
    if (!button || screen === 'game') return
    const context = getAudioContext()
    if (context.state !== 'running') void context.resume().catch(() => {})
    const back = button.getAttribute('aria-label') === '返回' || button.textContent === '返回'
    chime(back ? [740, 554] : button.matches('.primary') ? [659, 988] : [880], settings.uiVolume)
  }
}
