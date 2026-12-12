export const outputs = {
  speaker: '设备扬声器',
  wired: '有线耳机',
  bluetooth: '蓝牙耳机',
} as const
export type Output = keyof typeof outputs
export const defaults = {
  volume: 0.8,
  hitVolume: 0.58,
  menuVolume: 0.48,
  uiVolume: 0.36,
  offset: 0,
  visual: 0,
  lineHeight: 72,
  speed: 1,
  quality: 2,
  theme: 0,
  output: 'speaker' as Output,
  delays: { speaker: 0, wired: 0, bluetooth: 0 },
}
export type Settings = typeof defaults

export function restoreSettings(value: Partial<Settings>): Settings {
  const number = (value: number | undefined, min: number, max: number, fallback: number) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, value!)) : fallback
  const offset = Math.round(number(value.offset, -250, 250, 0))
  const output =
    value.output && Object.prototype.hasOwnProperty.call(outputs, value.output)
      ? value.output
      : defaults.output
  return {
    volume: number(value.volume, 0, 1, defaults.volume),
    menuVolume: number(value.menuVolume, 0, 1, defaults.menuVolume),
    uiVolume: number(value.uiVolume, 0, 1, defaults.uiVolume),
    hitVolume: number(value.hitVolume, 0, 1, defaults.hitVolume),
    offset,
    visual: number(value.visual, -250, 250, 0),
    lineHeight: number(value.lineHeight, 58, 81, defaults.lineHeight),
    speed: number(value.speed, 0.65, 2.25, 1),
    quality: Math.round(number(value.quality, 0, 3, defaults.quality)),
    theme: Math.round(number(value.theme, 0, 3, 0)),
    output,
    delays: {
      speaker: number(value.delays?.speaker, -250, 250, output === 'speaker' ? offset : 0),
      wired: number(value.delays?.wired, -250, 250, output === 'wired' ? offset : 0),
      bluetooth: number(value.delays?.bluetooth, -250, 250, output === 'bluetooth' ? offset : 0),
    },
  }
}
