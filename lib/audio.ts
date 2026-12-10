export class AudioClock {
  private context: AudioContext
  private source?: AudioBufferSourceNode
  private gain: GainNode
  private started = 0
  private offset = 0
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
    if (this.source) return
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
    this.pause()
    this.gain.disconnect()
  }
}

let context: AudioContext | undefined
const bufferCache = new Map<string, Promise<AudioBuffer>>()
export async function loadAudio(url: string) {
  context ??= new AudioContext({ latencyHint: 'interactive' })
  const audioContext = context
  await audioContext.resume()
  if (!bufferCache.has(url)) {
    if (bufferCache.size >= 3) bufferCache.delete(bufferCache.keys().next().value!)
    const loading = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error('音频加载失败')
        return response.arrayBuffer()
      })
      .then((data) => audioContext.decodeAudioData(data))
      .catch((error) => {
        bufferCache.delete(url)
        throw error
      })
    bufferCache.set(url, loading)
  }
  return { context: audioContext, buffer: await bufferCache.get(url)! }
}
