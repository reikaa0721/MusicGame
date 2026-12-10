export class AudioClock {
  private context: AudioContext
  private source?: AudioBufferSourceNode
  private gain: GainNode
  private started = 0
  private offset = 0
  private disposed = false
  constructor(
    readonly buffer: AudioBuffer,
    context: AudioContext,
    volume: number
  ) {
    this.context = context
    this.gain = context.createGain()
    this.gain.gain.value = volume
    this.gain.connect(context.destination)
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
  }
}

let context: AudioContext | undefined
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
  context ??= new AudioContext({ latencyHint: 'interactive' })
  const audioContext = context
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
