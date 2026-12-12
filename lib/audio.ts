export class AudioClock {
  private context: AudioContext
  private source?: AudioBufferSourceNode
  private gain: GainNode
  private hitSamples: AudioBuffer[]
  private hitGain: GainNode
  private started = 0
  private offset = 0
  private disposed = false
  constructor(
    readonly buffer: AudioBuffer,
    context: AudioContext,
    volume: number,
    hitVolume = 0.45
  ) {
    this.context = context
    this.hitGain = context.createGain()
    this.hitGain.gain.value = hitVolume
    this.hitGain.connect(context.destination)
    // Synthesize two short percussion samples once, outside the input path.
    this.hitSamples = [960, 1440].map(frequency => {
      const sample = context.createBuffer(1, Math.ceil(context.sampleRate * 0.14), context.sampleRate)
      const data = sample.getChannelData(0)
      for (let i = 0; i < data.length; i++) {
        const t = i / context.sampleRate
        const phase = 2 * Math.PI * frequency * t
        const punch = Math.sin(2 * Math.PI * (145 * t + 1.8 * (1 - Math.exp(-110 * t))))
        const snap = Math.sin(phase) + 0.52 * Math.sin(phase * 2.71)
        const shimmer = Math.sin(phase * 1.5 + 32 * t * t)
        data[i] = Math.min(1, t * 2300) * (
          0.52 * punch * Math.exp(-54 * t) + 0.38 * snap * Math.exp(-108 * t) +
          0.14 * shimmer * Math.exp(-37 * t))
      }
      return sample
    })
    this.gain = context.createGain()
    this.gain.gain.value = volume
    this.gain.connect(context.destination)
  }
  hit(bright: boolean) {
    if (!this.hitGain.gain.value || this.disposed) return
    const source = this.context.createBufferSource()
    source.buffer = this.hitSamples[Number(bright)]
    source.connect(this.hitGain)
    source.onended = () => source.disconnect()
    source.start()
  }
  get state() {
    return this.context.state
  }
  get position() {
    return this.offset + (this.source ? this.context.currentTime - this.started : 0)
  }
  async play() {
    await this.context.resume()
    if (this.source || this.disposed) return
    this.source = this.context.createBufferSource()
    this.source.buffer = this.buffer
    this.source.connect(this.gain)
    this.started = this.context.currentTime
    this.source.start(this.started, Math.min(this.offset, this.buffer.duration))
  }
  pause() {
    if (!this.source) return
    this.offset = this.position
    this.source.stop()
    this.source.disconnect()
    this.source = undefined
  }
  dispose() {
    this.disposed = true
    this.pause()
    this.gain.disconnect()
    this.hitGain.disconnect()
  }
}

let context: AudioContext | undefined
export function getAudioContext() {
  context ??= new AudioContext({ latencyHint: 'interactive' })
  return context
}
const rawAudio = new Map<string, Promise<ArrayBuffer>>()
let decoded: { url: string; loading: Promise<AudioBuffer> } | undefined

export function preloadAudio(url: string) {
  const cached = rawAudio.get(url)
  if (cached) return cached
  if (rawAudio.size >= 2) rawAudio.delete(rawAudio.keys().next().value!)
  const download = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error('音频加载失败')
      return response.arrayBuffer()
    })
    .catch((error) => {
      if (rawAudio.get(url) === download) rawAudio.delete(url)
      throw error
    })
  rawAudio.set(url, download)
  return download
}

export async function loadAudio(url: string) {
  const audioContext = getAudioContext()
  await audioContext.resume()
  if (decoded?.url !== url) {
    const loading = preloadAudio(url)
      .then((data) => audioContext.decodeAudioData(data.slice(0)))
      .catch((error) => {
        if (decoded?.loading === loading) decoded = undefined
        throw error
      })
    decoded = { url, loading }
  }
  return { context: audioContext, buffer: await decoded.loading }
}
